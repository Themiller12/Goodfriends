import AsyncStorage from '@react-native-async-storage/async-storage';
import {NativeModules, Platform} from 'react-native';
import nacl from 'tweetnacl';
import {encodeBase64, decodeUTF8} from 'tweetnacl-util';
import SecureStorage from './SecureStorage';

export const PIN_LENGTH = 6;
export const LOCK_DELAYS = [
  {label: '30 s', ms: 30_000},
  {label: '1 min', ms: 60_000},
  {label: '5 min', ms: 300_000},
] as const;

const CONFIG_KEY = '@app_lock';
const PIN_KEY = 'app_lock_pin';
const MAX_FREE_ATTEMPTS = 5;

export type BiometricStatus = 'available' | 'none_enrolled' | 'unavailable';
export type BiometricResult = 'success' | 'cancelled' | 'failed';

export interface LockConfig {
  enabled: boolean;
  biometric: boolean;
  delayMs: number;
  // Proposition de sécurisation déjà faite (acceptée ou refusée)
  offered: boolean;
  failedAttempts: number;
  lockedUntil: number;
}

const DEFAULT_CONFIG: LockConfig = {
  enabled: false,
  biometric: false,
  delayMs: LOCK_DELAYS[0].ms,
  offered: false,
  failedAttempts: 0,
  lockedUntil: 0,
};

interface NativeBiometric {
  getStatus(): Promise<BiometricStatus>;
  authenticate(title: string, subtitle: string | null, cancelLabel: string): Promise<BiometricResult>;
}

const nativeBiometric: NativeBiometric | undefined = NativeModules.GoodfriendsBiometric;

const hashPin = (pin: string, salt: string) => encodeBase64(nacl.hash(decodeUTF8(`${salt}:${pin}`)));

type Listener = () => void;

class AppLockService {
  private config: LockConfig = {...DEFAULT_CONFIG};
  private loaded: Promise<void> | null = null;
  private locked = false;
  private backgroundedAt: number | null = null;
  private listeners = new Set<Listener>();

  private load(): Promise<void> {
    if (!this.loaded) {
      this.loaded = (async () => {
        try {
          const raw = await AsyncStorage.getItem(CONFIG_KEY);
          this.config = {...DEFAULT_CONFIG, ...(raw ? JSON.parse(raw) : {})};
        } catch {}
        // Verrouillé dès le démarrage à froid
        this.locked = this.config.enabled;
        this.emit();
      })();
    }
    return this.loaded;
  }

  private async save() {
    await AsyncStorage.setItem(CONFIG_KEY, JSON.stringify(this.config));
    this.emit();
  }

  private emit() {
    this.listeners.forEach(listener => {
      try {
        listener();
      } catch {}
    });
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  async init() {
    await this.load();
  }

  isLocked() {
    return this.locked;
  }

  async getConfig(): Promise<LockConfig> {
    await this.load();
    return {...this.config};
  }

  async shouldOffer(): Promise<boolean> {
    await this.load();
    return !this.config.offered && !this.config.enabled;
  }

  async markOffered() {
    await this.load();
    if (this.config.offered) return;
    this.config.offered = true;
    await this.save();
  }

  // ── Code ──────────────────────────────────────────────────────────────────

  async enable(pin: string) {
    await this.load();
    const salt = encodeBase64(nacl.randomBytes(16));
    await SecureStorage.setItem(PIN_KEY, `${salt}:${hashPin(pin, salt)}`);
    this.config = {...this.config, enabled: true, offered: true, failedAttempts: 0, lockedUntil: 0};
    await this.save();
  }

  async disable() {
    await this.load();
    await SecureStorage.removeItem(PIN_KEY);
    this.config = {...this.config, enabled: false, biometric: false, failedAttempts: 0, lockedUntil: 0};
    this.locked = false;
    await this.save();
  }

  async setBiometric(enabled: boolean) {
    await this.load();
    this.config = {...this.config, biometric: enabled && this.config.enabled};
    await this.save();
  }

  async setDelay(delayMs: number) {
    await this.load();
    this.config = {...this.config, delayMs};
    await this.save();
  }

  /** Secondes d'attente restantes après trop d'échecs, 0 si la saisie est possible. */
  async getLockoutSeconds(): Promise<number> {
    await this.load();
    return Math.max(0, Math.ceil((this.config.lockedUntil - Date.now()) / 1000));
  }

  async verifyPin(pin: string): Promise<boolean> {
    await this.load();
    if ((await this.getLockoutSeconds()) > 0) return false;
    const stored = await SecureStorage.getItem(PIN_KEY);
    const [salt, hash] = stored ? stored.split(':') : ['', ''];
    if (stored && hashPin(pin, salt) === hash) {
      this.config = {...this.config, failedAttempts: 0, lockedUntil: 0};
      await this.save();
      return true;
    }
    const failedAttempts = this.config.failedAttempts + 1;
    // Délai croissant à partir du 5e échec : 30 s, 60 s, 120 s…
    const extra = failedAttempts - MAX_FREE_ATTEMPTS;
    const lockedUntil = extra >= 0 ? Date.now() + 30_000 * 2 ** Math.min(extra, 6) : 0;
    this.config = {...this.config, failedAttempts, lockedUntil};
    await this.save();
    return false;
  }

  // ── Biométrie ─────────────────────────────────────────────────────────────

  async getBiometricStatus(): Promise<BiometricStatus> {
    if (Platform.OS !== 'android' || !nativeBiometric) return 'unavailable';
    try {
      return await nativeBiometric.getStatus();
    } catch {
      return 'unavailable';
    }
  }

  async authenticateBiometric(title: string, subtitle?: string): Promise<BiometricResult> {
    if (!nativeBiometric) return 'failed';
    try {
      return await nativeBiometric.authenticate(title, subtitle ?? null, 'Annuler');
    } catch {
      return 'failed';
    }
  }

  // ── Verrouillage ──────────────────────────────────────────────────────────

  unlock() {
    this.locked = false;
    this.emit();
  }

  /** À appeler à chaque changement d'état de l'application (premier plan / arrière-plan). */
  async handleAppState(state: string) {
    await this.load();
    if (!this.config.enabled) return;
    if (state === 'background') {
      if (this.backgroundedAt === null) this.backgroundedAt = Date.now();
    } else if (state === 'active') {
      const since = this.backgroundedAt;
      this.backgroundedAt = null;
      if (since !== null && Date.now() - since >= this.config.delayMs && !this.locked) {
        this.locked = true;
        this.emit();
      }
    }
  }
}

export default new AppLockService();
