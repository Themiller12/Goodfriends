import AsyncStorage from '@react-native-async-storage/async-storage';
import {DEFAULT_QUICK_REACTION, QUICK_REACTION_CHOICES} from '../utils/reactions';

export type QuickReactionTarget = {scope: 'dm' | 'group'; targetId: string};

// Réaction envoyée par un double toucher, choisie par conversation et conservée sur l'appareil.
class QuickReactionService {
  private async key({scope, targetId}: QuickReactionTarget): Promise<string | null> {
    const raw = await AsyncStorage.getItem('@current_user');
    const user = raw ? JSON.parse(raw) : null;
    return user?.id ? `@quick_reaction_${user.id}_${scope}_${targetId}` : null;
  }

  async get(target: QuickReactionTarget): Promise<string> {
    try {
      const key = await this.key(target);
      const stored = key ? await AsyncStorage.getItem(key) : null;
      return stored && QUICK_REACTION_CHOICES.some(choice => choice.value === stored) ? stored : DEFAULT_QUICK_REACTION;
    } catch {
      return DEFAULT_QUICK_REACTION;
    }
  }

  async set(target: QuickReactionTarget, value: string): Promise<void> {
    if (!QUICK_REACTION_CHOICES.some(choice => choice.value === value)) throw new Error('Réaction invalide');
    const key = await this.key(target);
    if (!key) throw new Error('Utilisateur non connecté');
    await AsyncStorage.setItem(key, value);
  }
}

export default new QuickReactionService();
