import AsyncStorage from '@react-native-async-storage/async-storage';
import {DEFAULT_RECONTACT_SETTINGS, RecontactSettings} from '../utils/recontact';

const KEY = '@recontact_settings';

// Réglages des rappels « reprendre contact », propres à l'appareil.
class RecontactSettingsService {
  async get(): Promise<RecontactSettings> {
    try {
      const raw = await AsyncStorage.getItem(KEY);
      const stored = raw ? JSON.parse(raw) : {};
      return {
        enabled: typeof stored.enabled === 'boolean' ? stored.enabled : DEFAULT_RECONTACT_SETTINGS.enabled,
        defaultDays: Number.isInteger(stored.defaultDays) && stored.defaultDays > 0
          ? stored.defaultDays : DEFAULT_RECONTACT_SETTINGS.defaultDays,
      };
    } catch {
      return {...DEFAULT_RECONTACT_SETTINGS};
    }
  }

  async set(patch: Partial<RecontactSettings>): Promise<RecontactSettings> {
    const next = {...(await this.get()), ...patch};
    await AsyncStorage.setItem(KEY, JSON.stringify(next));
    return next;
  }
}

export default new RecontactSettingsService();
