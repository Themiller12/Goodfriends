import AsyncStorage from '@react-native-async-storage/async-storage';
import ApiClient from '../src/services/ApiClient';
import CacheService from '../src/services/CacheService';
import StorageServiceAPI from '../src/services/StorageServiceAPI';
import {Contact} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../src/services/ApiClient', () => ({post: jest.fn(), put: jest.fn()}));

const contact: Contact = {
  id: '1', firstName: 'Test', lastName: 'Contact', children: [], relationships: [],
  professionsStudies: [], groupIds: [], createdAt: new Date(), updatedAt: new Date(),
};
beforeEach(async () => {jest.clearAllMocks(); await AsyncStorage.clear();});

it('remplace aussi la date du cache par une année, pour ne pas recréer un ancien rappel hors ligne', async () => {
  await CacheService.cacheContacts([{...contact, dateOfBirth: new Date(1990, 5, 15)}]);
  jest.mocked(ApiClient.put).mockResolvedValueOnce({success: true});
  const updated = {...contact, birthYear: 1990, birthYearEstimated: false};
  await StorageServiceAPI.updateContact(updated);
  expect(ApiClient.put).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({dateOfBirth: null, birthYear: 1990}));
  const cached = await CacheService.getCachedContacts();
  expect(cached?.[0].dateOfBirth).toBeUndefined();
  expect(cached?.[0].birthYear).toBe(1990);
});

it('transmet le jour civil pour une création avec date complète et conserve la naissance dans le cache', async () => {
  await CacheService.cacheContacts([]);
  jest.mocked(ApiClient.post).mockResolvedValueOnce({success: true});
  await StorageServiceAPI.addContact({...contact, dateOfBirth: new Date(1990, 5, 15)});
  expect(ApiClient.post).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({dateOfBirth: '1990-06-15'}));
  expect((await CacheService.getCachedContacts())?.[0].id).toBe(contact.id);
});

it.each(['addContact', 'updateContact'] as const)('sérialise la naissance des enfants pour %s et la conserve dans le cache', async method => {
  await CacheService.cacheContacts([contact]);
  const request = method === 'addContact' ? ApiClient.post : ApiClient.put;
  jest.mocked(request).mockResolvedValueOnce({success: true});
  const children = [
    {id: 'full', firstName: 'Date', dateOfBirth: new Date(2018, 5, 15)},
    {id: 'year', firstName: 'Année', birthYear: 2018, birthYearEstimated: false},
    {id: 'age', firstName: 'Âge', birthYear: new Date().getFullYear(), birthYearEstimated: true, age: 0},
  ];
  await StorageServiceAPI[method]({...contact, children});
  expect(request).toHaveBeenCalledWith(expect.any(String), expect.objectContaining({
    children: [
      {...children[0], dateOfBirth: '2018-06-15'},
      {...children[1], dateOfBirth: null},
      {...children[2], dateOfBirth: null},
    ],
  }));
  expect((await CacheService.getCachedContacts())?.[0].children[1]).toEqual(children[1]);
});

it('transmet les informations partielles et invalide le cache lors d’un ajout direct d’enfant', async () => {
  await CacheService.cacheContacts([contact]);
  jest.mocked(ApiClient.post).mockResolvedValueOnce({success: true, data: {id: 'child'}});
  await StorageServiceAPI.addChild(contact.id, {firstName: 'Enfant', birthYear: 2018});
  expect(ApiClient.post).toHaveBeenCalledWith(expect.stringContaining('action=child'), expect.objectContaining({
    contactId: contact.id, dateOfBirth: null, birthYear: 2018,
  }));
  expect(await CacheService.isContactsCacheValid()).toBe(false);
});
