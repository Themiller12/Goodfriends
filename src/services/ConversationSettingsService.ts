import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiClient from './ApiClient';

export type ConversationTarget = {scope: 'dm' | 'group'; targetId: string};
export type MuteDuration = '1h' | '6h' | '24h' | 'forever' | 'off';
export const isMutedUntil = (until: number, now = Date.now()) => until === -1 || until > now;

class ConversationSettingsService {
  private async key({scope, targetId}: ConversationTarget) {
    const raw = await AsyncStorage.getItem('@current_user');
    const user = raw ? JSON.parse(raw) : null;
    if (!user?.id) throw new Error('Utilisateur non connecté');
    return `@conversation_mute_${user.id}_${scope}_${targetId}`;
  }

  async getCached(target: ConversationTarget): Promise<number> {
    const raw = await AsyncStorage.getItem(await this.key(target));
    if (!raw) return 0;
    const value = Number(raw);
    if (!Number.isSafeInteger(value) || value < -1) throw new Error('Préférence de notification invalide');
    return value;
  }

  async isMuted(target: ConversationTarget): Promise<boolean> {
    return isMutedUntil(await this.getCached(target));
  }

  async load(target: ConversationTarget): Promise<number> {
    const key = await this.key(target);
    const response = await ApiClient.get<{success: boolean; data: {mutedUntil: number}; message?: string}>(
      `/conversation_settings.php?scope=${target.scope}&targetId=${encodeURIComponent(target.targetId)}`,
    );
    if (!response.success) throw new Error(response.message || 'Préférences indisponibles');
    await AsyncStorage.setItem(key, String(response.data.mutedUntil));
    return response.data.mutedUntil;
  }

  async setMute(target: ConversationTarget, duration: MuteDuration): Promise<number> {
    const key = await this.key(target);
    const response = await ApiClient.put<{success: boolean; data: {mutedUntil: number}; message?: string}>(
      '/conversation_settings.php', {...target, duration},
    );
    if (!response.success) throw new Error(response.message || 'Modification impossible');
    await AsyncStorage.setItem(key, String(response.data.mutedUntil));
    return response.data.mutedUntil;
  }
}

export default new ConversationSettingsService();
