import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiClient from './ApiClient';
import API_CONFIG from '../config/api';
import {ContactGift, ContactGiftInput} from '../types';

interface ApiResult<T> {
  success: boolean;
  message?: string;
  data?: T;
}

const EP = API_CONFIG.ENDPOINTS.CONTACT_GIFTS;
const cacheKey = (contactId: string) => `@contact_gifts_${contactId}`;
const newId = () => `gift_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const expectData = <T>(response: ApiResult<T>, fallback: string): T => {
  if (!response.success || response.data === undefined) throw new Error(response.message || fallback);
  return response.data;
};

// Idées cadeaux et cadeaux offerts d'un contact : cache de l'appareil puis serveur.
class ContactGiftsService {
  async getCached(contactId: string): Promise<ContactGift[]> {
    try {
      const raw = await AsyncStorage.getItem(cacheKey(contactId));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private async writeCache(contactId: string, gifts: ContactGift[]) {
    await AsyncStorage.setItem(cacheKey(contactId), JSON.stringify(gifts));
  }

  async load(contactId: string): Promise<ContactGift[]> {
    const gifts = expectData(
      await ApiClient.get<ApiResult<ContactGift[]>>(`${EP}?contactId=${encodeURIComponent(contactId)}`),
      'Cadeaux indisponibles',
    );
    await this.writeCache(contactId, gifts);
    return gifts;
  }

  async create(contactId: string, input: ContactGiftInput): Promise<ContactGift> {
    const gift = expectData(
      await ApiClient.post<ApiResult<ContactGift>>(EP, {...input, contactId, id: newId()}),
      "Impossible d'enregistrer le cadeau",
    );
    await this.writeCache(contactId, [gift, ...(await this.getCached(contactId)).filter(g => g.id !== gift.id)]);
    return gift;
  }

  async update(contactId: string, id: string, input: ContactGiftInput): Promise<ContactGift> {
    const gift = expectData(
      await ApiClient.put<ApiResult<ContactGift>>(EP, {...input, id}),
      'Impossible de modifier le cadeau',
    );
    await this.writeCache(contactId, (await this.getCached(contactId)).map(g => (g.id === id ? gift : g)));
    return gift;
  }

  async remove(contactId: string, id: string): Promise<void> {
    const response = await ApiClient.delete<ApiResult<unknown>>(`${EP}?id=${encodeURIComponent(id)}`);
    if (!response.success) throw new Error(response.message || 'Impossible de supprimer le cadeau');
    await this.writeCache(contactId, (await this.getCached(contactId)).filter(g => g.id !== id));
  }
}

export default new ContactGiftsService();
