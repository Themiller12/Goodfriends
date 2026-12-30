import React from 'react';
import {TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import HomeScreen from '../src/screens/HomeScreen';
import ContactProfileScreen from '../src/screens/ContactProfileScreen';
import ContactDetailScreen from '../src/screens/ContactDetailScreen';
import StorageService from '../src/services/StorageService';
import CacheService from '../src/services/CacheService';
import {Contact} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-svg', () => ({__esModule: true, default: 'Svg', Line: 'Line'}));
jest.mock('react-native-reanimated', () => ({
  useSharedValue: (value: number) => ({value}), useAnimatedReaction: jest.fn(),
  withDecay: jest.fn(), cancelAnimation: jest.fn(), runOnJS: (fn: () => void) => fn,
}));
jest.mock('react-native-gesture-handler', () => ({
  GestureDetector: 'GestureDetector',
  Gesture: {Pan: () => ({
    onBegin: jest.fn().mockReturnThis(), onUpdate: jest.fn().mockReturnThis(), onEnd: jest.fn().mockReturnThis(),
  })},
}));
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {
  background: '#fff', primary: '#673ab7', secondary: '#673ab7', accent: '#673ab7',
}})}));
jest.mock('../src/components/MessagesLoading', () => 'MessagesLoading');
jest.mock('../src/components/LoadingView', () => 'LoadingView');
jest.mock('../src/components/OnlineIndicator', () => 'OnlineIndicator');
jest.mock('../src/components/RelationsEditor', () => 'RelationsEditor');
jest.mock('../src/components/BirthInformationInput', () => 'BirthInformationInput');
jest.mock('../src/components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/services/StorageService', () => ({
  getContacts: jest.fn(), getGroups: jest.fn().mockResolvedValue([]),
}));
jest.mock('../src/services/CacheService', () => ({
  getCachedContacts: jest.fn(), invalidateCache: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../src/services/ContactService', () => ({}));
jest.mock('../src/services/NotificationService', () => ({}));
jest.mock('../src/services/MessageService', () => ({}));
jest.mock('../src/services/FriendRequestService', () => ({}));
jest.mock('../src/services/OnlineStatusService', () => ({getStatuses: jest.fn().mockResolvedValue({})}));

let tree: ReactTestRenderer;
const navigation = {
  addListener: jest.fn().mockReturnValue(jest.fn()), goBack: jest.fn(), navigate: jest.fn(), isFocused: jest.fn(),
};
const route = {params: {contactId: 'contact'}};
const loaders = () => tree.root.findAll(node => node.type === ('MessagesLoading' as React.ElementType));
beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  jest.mocked(CacheService.getCachedContacts).mockResolvedValue(null);
});
afterEach(async () => {if (tree) await act(async () => tree.unmount()); jest.useRealTimers(); jest.restoreAllMocks();});

it.each([
  ['réseau', <HomeScreen navigation={navigation} />, 'list'],
  ['fiche', <ContactProfileScreen navigation={navigation} route={route} />, 'profile'],
  ['édition', <ContactDetailScreen navigation={navigation} route={route} />, 'profile'],
])('anime le chargement du %s puis retire l’animation une fois la réponse vide reçue', async (_label, screen, variant) => {
  let resolve!: (contacts: Contact[]) => void;
  jest.mocked(StorageService.getContacts).mockReturnValueOnce(new Promise(done => {resolve = done;}));
  await act(async () => {tree = create(screen);});
  expect(loaders()).toHaveLength(1);
  expect(loaders()[0].props.variant).toBe(variant);
  await act(async () => resolve([]));
  expect(loaders()).toHaveLength(0);
});

it.each<{cached: Contact[]}>([{cached: []}, {cached: [{
  id: 'contact', firstName: 'Cache', lastName: 'Contact', relationships: [], groupIds: [],
  children: [], professionsStudies: [],
  createdAt: new Date(), updatedAt: new Date(),
}]}])('affiche immédiatement un réseau en cache, même vide', async ({cached}) => {
  jest.mocked(CacheService.getCachedContacts).mockResolvedValue(cached);
  jest.mocked(StorageService.getContacts).mockReturnValueOnce(new Promise(() => {}));
  await act(async () => {tree = create(<HomeScreen navigation={navigation} />);});
  expect(loaders()).toHaveLength(0);
  if (cached.length) expect(JSON.stringify(tree.toJSON())).toContain('Cache');
});

it('arrête le chargement en cas d’erreur et permet une nouvelle tentative', async () => {
  const error = new Error('Réseau indisponible');
  const log = jest.spyOn(console, 'error').mockImplementation(() => {});
  jest.mocked(StorageService.getContacts).mockRejectedValueOnce(error);
  await act(async () => {tree = create(<HomeScreen navigation={navigation} />);});
  expect(loaders()).toHaveLength(0);
  expect(log).toHaveBeenCalledWith('[HomeScreen] Erreur chargement du réseau:', error);
  let resolve!: (contacts: Contact[]) => void;
  jest.mocked(StorageService.getContacts).mockReturnValueOnce(new Promise(done => {resolve = done;}));
  await act(async () => tree.root.findAllByType(TouchableOpacity)
    .find(node => node.props.accessibilityRole === 'button')!.props.onPress());
  expect(loaders()).toHaveLength(1);
  await act(async () => resolve([]));
  expect(loaders()).toHaveLength(0);
});
