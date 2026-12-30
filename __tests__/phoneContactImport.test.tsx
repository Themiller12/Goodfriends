import React from 'react';
import {FlatList} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import Contacts, {Contact as PhoneContact} from 'react-native-contacts';
import AddContactScreen from '../src/screens/AddContactScreen';
import {clearPhoneContactsCache} from '../src/utils/phoneContacts';

jest.mock('react-native-contacts', () => ({
  requestPermission: jest.fn().mockResolvedValue('authorized'), getAllWithoutPhotos: jest.fn(),
}));
jest.mock('react-native-image-picker', () => ({launchImageLibrary: jest.fn()}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7', background: '#fff'}})}));
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../src/components/LoadingView', () => 'LoadingView');
jest.mock('../src/components/RelationsEditor', () => 'RelationsEditor');
jest.mock('../src/components/BirthInformationInput', () => 'BirthInformationInput');
jest.mock('../src/services/ContactService', () => ({}));
jest.mock('../src/services/StorageService', () => ({
  getContacts: jest.fn().mockResolvedValue([]), getGroups: jest.fn().mockResolvedValue([]),
}));
jest.mock('../src/services/NotificationService', () => ({}));

const nativeContact: PhoneContact = {
  recordID: '1', backTitle: '', company: null, emailAddresses: [{label: 'travail', email: 'emilie@example.test'}], displayName: null,
  familyName: 'Dupont', givenName: 'Émilie', middleName: '', jobTitle: null, phoneNumbers: [{label: 'mobile', number: '+33 6 12 34 56 78'}],
  hasThumbnail: false, thumbnailPath: '', isStarred: false, postalAddresses: [],
  prefix: null, suffix: null, department: null, imAddresses: [], urlAddresses: [], note: null,
};

describe('import depuis le téléphone', () => {
  let tree: ReactTestRenderer;
  const navigation = {goBack: jest.fn(), navigate: jest.fn()};
  const openPicker = async () => {
    await act(async () => {tree = create(<AddContactScreen navigation={navigation} />);});
    await act(async () => {tree.root.findByProps({accessibilityLabel: 'Importer des contacts du téléphone'}).props.onPress();});
  };
  beforeEach(() => {jest.clearAllMocks(); clearPhoneContactsCache();});
  afterEach(async () => {if (tree) await act(async () => tree.unmount());});

  it('affiche le chargement avant la fin de la lecture native et ne rouvre pas une modale fermée', async () => {
    let resolve!: (value: PhoneContact[]) => void;
    jest.mocked(Contacts.getAllWithoutPhotos).mockReturnValueOnce(new Promise(done => {resolve = done;}));
    await openPicker();
    expect(tree.root.findByProps({label: 'Chargement des contacts du téléphone…'})).toBeDefined();
    expect(Contacts.getAllWithoutPhotos).toHaveBeenCalledTimes(1);
    await act(async () => tree.root.findByProps({accessibilityLabel: 'Fermer la recherche de contacts'}).props.onPress());
    await act(async () => resolve([nativeContact]));
    const picker = tree.root.findAllByProps({statusBarTranslucent: true})
      .find(node => node.findAllByProps({accessibilityLabel: 'Rechercher un contact du téléphone'}).length > 0)!;
    expect(picker.props.visible).toBe(false);
  });

  it('recherche dans un grand répertoire puis limite le rendu aux lignes visibles', async () => {
    const contacts: PhoneContact[] = Array.from({length: 5000}, (_, i) => ({...nativeContact, recordID: String(i), givenName: `Contact ${i}`, emailAddresses: []}));
    contacts[3141] = {...nativeContact, recordID: '3141'};
    jest.mocked(Contacts.getAllWithoutPhotos).mockResolvedValueOnce(contacts);
    await openPicker();
    await act(async () => tree.root.findByProps({accessibilityLabel: 'Rechercher un contact du téléphone'}).props.onChangeText('emilie@'));
    const list = tree.root.findByType(FlatList);
    expect(list.props.data.map((item: {contact: PhoneContact}) => item.contact.recordID)).toEqual(['3141']);
    expect(list.props.initialNumToRender).toBe(15);
    expect(list.props.getItemLayout(null, 3141)).toEqual({length: 86, offset: 86 * 3141, index: 3141});
  });

  it('réaffiche aussitôt le répertoire déjà lu sans le relire', async () => {
    jest.mocked(Contacts.getAllWithoutPhotos).mockResolvedValueOnce([nativeContact]);
    await openPicker();
    await act(async () => tree.root.findByProps({accessibilityLabel: 'Fermer la recherche de contacts'}).props.onPress());
    await act(async () => tree.root.findByProps({accessibilityLabel: 'Importer des contacts du téléphone'}).props.onPress());
    expect(tree.root.findAllByProps({label: 'Chargement des contacts du téléphone…'})).toHaveLength(0);
    expect(tree.root.findByType(FlatList).props.data).toHaveLength(1);
    expect(Contacts.getAllWithoutPhotos).toHaveBeenCalledTimes(1);
  });
});
