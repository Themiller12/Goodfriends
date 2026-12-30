import React from 'react';
import {Text, TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import ContactProfileScreen from '../src/screens/ContactProfileScreen';
import StorageService from '../src/services/StorageService';
import {Contact} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/MessagesLoading', () => 'MessagesLoading');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7'}})}));
jest.mock('../src/services/StorageService', () => ({getContacts: jest.fn()}));
jest.mock('../src/services/CacheService', () => ({invalidateCache: jest.fn().mockResolvedValue(undefined)}));
jest.mock('../src/services/FriendRequestService', () => ({}));
jest.mock('../src/components/ContactNotesSection', () => 'ContactNotesSection');
jest.mock('../src/components/ContactGiftsSection', () => 'ContactGiftsSection');
jest.mock('../src/components/ContactRhythmCard', () => 'ContactRhythmCard');

const contact: Contact = {
  id: 'parent', firstName: 'Parent', lastName: 'Contact', relationships: [], professionsStudies: [], groupIds: [],
  createdAt: new Date(), updatedAt: new Date(),
  children: [
    {id: 'anna', firstName: 'Anna', gender: 'female', notes: 'Aime dessiner', gifts: ['Livre', 'Crayons'], birthYear: 2018},
    {id: 'leo', firstName: 'Léo'},
  ],
};
const navigation = {addListener: jest.fn().mockReturnValue(jest.fn()), goBack: jest.fn(), navigate: jest.fn()};
let tree: ReactTestRenderer;
const modal = () => tree.root.findByType('Modal' as React.ElementType);
const text = () => modal().findAllByType(Text).map(node => node.props.children);
const openChild = async (name: string) => {
  await act(async () => tree.root.findAllByType(TouchableOpacity)
    .find(node => node.props.accessibilityLabel === `Afficher les informations de ${name}`)!.props.onPress());
};

beforeEach(async () => {
  jest.clearAllMocks();
  jest.mocked(StorageService.getContacts).mockResolvedValue([contact]);
  await act(async () => {tree = create(<ContactProfileScreen navigation={navigation} route={{params: {contactId: contact.id}}} />);});
});
afterEach(async () => {await act(async () => tree.unmount());});

it('affiche le sexe, les notes et chaque cadeau au clic, puis ferme la modale', async () => {
  expect(modal().props.visible).toBe(false);
  await openChild('Anna');
  expect(modal().props.visible).toBe(true);
  expect(text()).toEqual(expect.arrayContaining(['Anna', 'Féminin', 'Aime dessiner', 'Livre', 'Crayons']));
  await act(async () => modal().findAllByType(TouchableOpacity)
    .find(node => node.props.accessibilityLabel === "Fermer les informations de l'enfant")!.props.onPress());
  expect(modal().props.visible).toBe(false);
  expect(navigation.navigate).not.toHaveBeenCalled();
});

it('affiche les informations manquantes sans conserver celles de l’enfant précédent et accepte le retour Android', async () => {
  await openChild('Anna');
  await act(async () => modal().props.onRequestClose());
  expect(modal().props.visible).toBe(false);
  await openChild('Léo');
  expect(text()).toEqual(expect.arrayContaining(['Léo', 'Non renseigné', 'Aucune note', 'Aucun cadeau renseigné']));
  expect(text()).not.toContain('Aime dessiner');
  expect(text()).not.toContain('Livre');
  await act(async () => modal().props.onRequestClose());
  expect(modal().props.visible).toBe(false);
});
