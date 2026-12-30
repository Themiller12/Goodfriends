import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiClient from '../src/services/ApiClient';
import ContactNotesService from '../src/services/ContactNotesService';
import ContactGiftsService from '../src/services/ContactGiftsService';
import {DEFAULT_RECONTACT_SETTINGS, frequencyLabel, reminderThresholdDays} from '../src/utils/recontact';
import {describeOffer} from '../src/components/ContactGiftsSection';
import {formatPartialDate, parseIsoDate, toIsoDate} from '../src/utils/partialDate';
import {ContactNote} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ModalCloseButton', () => 'ModalCloseButton');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#123'}})}));
jest.mock('../src/services/ApiClient', () => ({get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn()}));

const note = (id: string, content: string): ContactNote => ({
  id, contactId: 'c1', kind: 'note', content, eventDate: null, datePrecision: 'day', remindOn: null,
  createdAt: '2026-03-01 10:00:00', updatedAt: '2026-03-01 10:00:00',
});

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
});

describe('rythme de contact', () => {
  it('applique le rythme du contact, le rythme par défaut ou aucun rappel', () => {
    const settings = {...DEFAULT_RECONTACT_SETTINGS, defaultDays: 30};
    expect(reminderThresholdDays({}, settings)).toBe(30);
    expect(reminderThresholdDays({contactFrequencyDays: null}, settings)).toBe(30);
    expect(reminderThresholdDays({contactFrequencyDays: 14}, settings)).toBe(14);
    expect(reminderThresholdDays({contactFrequencyDays: 0}, settings)).toBeNull();
  });

  it('désactive tous les rappels quand le réglage général est coupé', () => {
    const off = {...DEFAULT_RECONTACT_SETTINGS, enabled: false};
    expect(reminderThresholdDays({contactFrequencyDays: 7}, off)).toBeNull();
  });

  it('nomme les rythmes proposés', () => {
    expect(frequencyLabel(null)).toBe('Par défaut');
    expect(frequencyLabel(90)).toBe('3 mois');
    expect(frequencyLabel(0)).toBe('Pas de rappel');
    expect(frequencyLabel(45)).toBe('45 jours');
  });
});

describe('dates partielles', () => {
  it('formate le jour, le mois ou l\'année sans décalage de fuseau', () => {
    expect(formatPartialDate('2026-03-01', 'month')).toBe('mars 2026');
    expect(formatPartialDate('2026-03-01', 'year')).toBe('2026');
    expect(formatPartialDate('2026-03-17', 'day')).toBe('17 mars 2026');
    expect(formatPartialDate(null)).toBe('');
    expect(toIsoDate(parseIsoDate('2026-01-31')!)).toBe('2026-01-31');
  });

  it('décrit un cadeau offert avec son occasion et son année', () => {
    expect(describeOffer({occasion: 'Noël', offeredOn: '2025-12-25'})).toBe('Noël 2025');
    expect(describeOffer({occasion: null, offeredOn: '2025-12-25'})).toBe('2025');
    expect(describeOffer({occasion: 'Mariage', offeredOn: null})).toBe('Mariage');
  });
});

describe('notes datées', () => {
  it('garde un cache local synchronisé après création, modification et suppression', async () => {
    const created = note('n1', 'Déménage à Lyon');
    jest.mocked(ApiClient.post).mockResolvedValueOnce({success: true, data: created});
    await ContactNotesService.create('c1', {kind: 'move', content: 'Déménage à Lyon', eventDate: '2026-03-01', datePrecision: 'month', remindOn: null});
    expect(jest.mocked(ApiClient.post).mock.calls[0][1]).toEqual(expect.objectContaining({contactId: 'c1', id: expect.stringMatching(/^note_/)}));
    expect(await ContactNotesService.getCached('c1')).toEqual([created]);

    const edited = {...created, content: 'A déménagé à Lyon'};
    jest.mocked(ApiClient.put).mockResolvedValueOnce({success: true, data: edited});
    await ContactNotesService.update('c1', 'n1', {kind: 'move', content: edited.content, eventDate: null, datePrecision: 'day', remindOn: null});
    expect(await ContactNotesService.getCached('c1')).toEqual([edited]);

    jest.mocked(ApiClient.delete).mockResolvedValueOnce({success: true});
    await ContactNotesService.remove('c1', 'n1');
    expect(await ContactNotesService.getCached('c1')).toEqual([]);
  });

  it('refuse une réponse en échec sans toucher au cache', async () => {
    jest.mocked(ApiClient.post).mockResolvedValueOnce({success: false, message: 'Texte requis'});
    await expect(ContactNotesService.create('c1', {kind: 'note', content: '', eventDate: null, datePrecision: 'day', remindOn: null}))
      .rejects.toThrow('Texte requis');
    expect(await ContactNotesService.getCached('c1')).toEqual([]);
  });

  it('reprend les anciennes notes locales une seule fois, sans doublon après un échec réseau', async () => {
    const legacy = [
      {id: 'b', text: 'Plus récente', createdAt: '2026-02-10T08:00:00.000Z', updatedAt: '2026-02-10T08:00:00.000Z'},
      {id: 'a', text: 'Plus ancienne', createdAt: '2026-01-05T08:00:00.000Z', updatedAt: '2026-01-05T08:00:00.000Z'},
    ];
    await AsyncStorage.setItem('@note_entries_c1', JSON.stringify(legacy));
    jest.mocked(ApiClient.post)
      .mockResolvedValueOnce({success: true, data: note('s1', 'Plus ancienne')})
      .mockRejectedValueOnce(new Error('hors ligne'));
    await expect(ContactNotesService.migrateLegacy('c1')).rejects.toThrow('hors ligne');
    expect(JSON.parse((await AsyncStorage.getItem('@note_entries_c1'))!).map((n: {id: string}) => n.id)).toEqual(['b']);

    jest.mocked(ApiClient.post).mockResolvedValueOnce({success: true, data: note('s2', 'Plus récente')});
    expect(await ContactNotesService.migrateLegacy('c1')).toBe(true);
    expect(ApiClient.post).toHaveBeenCalledTimes(3);
    expect(jest.mocked(ApiClient.post).mock.calls.map(call => call[1].content)).toEqual(['Plus ancienne', 'Plus récente', 'Plus récente']);
    expect(await AsyncStorage.getItem('@note_entries_c1')).toBeNull();
    expect(await ContactNotesService.migrateLegacy('c1')).toBe(false);
    expect(ApiClient.post).toHaveBeenCalledTimes(3);
  });

  it('reprend l\'ancien champ notes du contact avec sa date de création', async () => {
    jest.mocked(ApiClient.post).mockResolvedValueOnce({success: true, data: note('s1', 'Ancienne note')});
    await ContactNotesService.migrateLegacy('c2', 'Ancienne note', '2025-06-20T10:00:00.000Z');
    expect(jest.mocked(ApiClient.post).mock.calls[0][1]).toEqual(expect.objectContaining({
      contactId: 'c2', content: 'Ancienne note', eventDate: '2025-06-20', kind: 'note',
    }));
  });
});

describe('idées cadeaux', () => {
  it('lit le cache puis remplace la liste par celle du serveur', async () => {
    const gift = {id: 'g1', contactId: 'c1', title: 'Livre', status: 'offered' as const, budget: 25, occasion: 'Noël',
      offeredOn: '2025-12-25', notes: null, createdAt: 'x', updatedAt: 'x'};
    jest.mocked(ApiClient.get).mockResolvedValueOnce({success: true, data: [gift]});
    expect(await ContactGiftsService.getCached('c1')).toEqual([]);
    expect(await ContactGiftsService.load('c1')).toEqual([gift]);
    expect(await ContactGiftsService.getCached('c1')).toEqual([gift]);
  });
});
