import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiClient from './ApiClient';
import API_CONFIG from '../config/api';
import {ContactNote, ContactNoteInput, NoteEntry} from '../types';

interface ApiResult<T> {
  success: boolean;
  message?: string;
  data?: T;
}

const EP = API_CONFIG.ENDPOINTS.CONTACT_NOTES;
const cacheKey = (contactId: string) => `@contact_notes_${contactId}`;
const migratedKey = (contactId: string) => `@notes_migrated_${contactId}`;
const newId = () => `note_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

const expectData = <T>(response: ApiResult<T>, fallback: string): T => {
  if (!response.success || response.data === undefined) throw new Error(response.message || fallback);
  return response.data;
};

// Notes datées d'un contact : lues depuis le cache de l'appareil puis rafraîchies depuis le serveur.
class ContactNotesService {
  async getCached(contactId: string): Promise<ContactNote[]> {
    try {
      const raw = await AsyncStorage.getItem(cacheKey(contactId));
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  private async writeCache(contactId: string, notes: ContactNote[]) {
    await AsyncStorage.setItem(cacheKey(contactId), JSON.stringify(notes));
  }

  async load(contactId: string): Promise<ContactNote[]> {
    const notes = expectData(
      await ApiClient.get<ApiResult<ContactNote[]>>(`${EP}?contactId=${encodeURIComponent(contactId)}`),
      'Notes indisponibles',
    );
    await this.writeCache(contactId, notes);
    return notes;
  }

  // Toutes les notes de l'utilisateur (rappels, fiche synthétique)
  async loadAll(): Promise<ContactNote[]> {
    return expectData(await ApiClient.get<ApiResult<ContactNote[]>>(EP), 'Notes indisponibles');
  }

  async create(contactId: string, input: ContactNoteInput): Promise<ContactNote> {
    const note = expectData(
      await ApiClient.post<ApiResult<ContactNote>>(EP, {...input, contactId, id: newId()}),
      "Impossible d'enregistrer la note",
    );
    await this.writeCache(contactId, [note, ...(await this.getCached(contactId)).filter(n => n.id !== note.id)]);
    return note;
  }

  async update(contactId: string, id: string, input: ContactNoteInput): Promise<ContactNote> {
    const note = expectData(
      await ApiClient.put<ApiResult<ContactNote>>(EP, {...input, id}),
      'Impossible de modifier la note',
    );
    await this.writeCache(contactId, (await this.getCached(contactId)).map(n => (n.id === id ? note : n)));
    return note;
  }

  async remove(contactId: string, id: string): Promise<void> {
    const response = await ApiClient.delete<ApiResult<unknown>>(`${EP}?id=${encodeURIComponent(id)}`);
    if (!response.success) throw new Error(response.message || 'Impossible de supprimer la note');
    await this.writeCache(contactId, (await this.getCached(contactId)).filter(n => n.id !== id));
  }

  // Les anciennes notes « Notes & Souvenirs » étaient stockées seulement sur l'appareil : elles passent sur le serveur une fois.
  async migrateLegacy(contactId: string, legacyText?: string, createdAt?: string): Promise<boolean> {
    if (await AsyncStorage.getItem(migratedKey(contactId))) return false;
    const key = `@note_entries_${contactId}`;
    const raw = await AsyncStorage.getItem(key);
    let entries: NoteEntry[] = [];
    try {
      entries = raw ? JSON.parse(raw) : [];
    } catch {}
    if (!entries.length && legacyText?.trim()) {
      const date = createdAt && !isNaN(new Date(createdAt).getTime()) ? createdAt : new Date().toISOString();
      entries = [{id: 'legacy', text: legacyText, createdAt: date, updatedAt: date}];
    }
    let remaining = [...entries];
    for (const entry of [...entries].reverse()) {
      const when = new Date(entry.createdAt);
      await this.create(contactId, {
        kind: 'note',
        content: entry.text,
        eventDate: isNaN(when.getTime()) ? null : when.toISOString().slice(0, 10),
        datePrecision: 'day',
        remindOn: null,
      });
      // Chaque note envoyée sort de la liste locale : un échec réseau ne provoque jamais de doublon à la relance
      remaining = remaining.filter(candidate => candidate !== entry);
      if (raw) await AsyncStorage.setItem(key, JSON.stringify(remaining));
    }
    await AsyncStorage.setItem(migratedKey(contactId), '1');
    await AsyncStorage.removeItem(key);
    return entries.length > 0;
  }
}

export default new ContactNotesService();
