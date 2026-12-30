import React from 'react';
import {TextInput, FlatList, TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import ConversationOptionsScreen from '../src/screens/ConversationOptionsScreen';
import MessageService, {Message} from '../src/services/MessageService';
import ConversationSettingsService from '../src/services/ConversationSettingsService';
import MessageFocusService from '../src/services/MessageFocusService';
import QuickReactionService from '../src/services/QuickReactionService';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockGoBack = jest.fn();
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({goBack: mockGoBack}),
  useRoute: () => ({params: {scope: 'dm', targetId: 'bob', title: 'Bob'}}),
}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('react-native-paper', () => ({Button: 'Button', Chip: 'Chip', ActivityIndicator: 'ActivityIndicator'}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {background: '#fff', primary: '#123'}})}));
jest.mock('../src/components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../src/components/AuthImage', () => 'AuthImage');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ZoomableView', () => 'ZoomableView');
jest.mock('../src/services/MessageService', () => ({getConversation: jest.fn()}));
jest.mock('../src/services/GroupChatService', () => ({}));
jest.mock('../src/services/AuthService', () => ({getCurrentUser: jest.fn().mockResolvedValue({id: 'alice'})}));
jest.mock('../src/services/StorageService', () => ({}));
jest.mock('../src/services/FriendRequestService', () => ({}));
jest.mock('../src/services/NotificationService', () => ({}));
jest.mock('../src/services/ConversationSettingsService', () => ({
  getCached: jest.fn().mockResolvedValue(0),
  load: jest.fn().mockResolvedValue(0),
  isMutedUntil: (until: number, now: number) => until === -1 || until > now,
}));
jest.mock('../src/services/MessageActionsService', () => ({
  messageContent: (m: Message) => ({
    id: m.id, text: m.message, photoUri: m.photoUrl, senderId: m.senderId, createdAt: m.createdAt,
  }),
}));

const message = (id: string, text: string, photoUrl?: string): Message => ({
  id, senderId: 'bob', receiverId: 'alice', message: text, photoUrl,
  createdAt: '2026-11-29 10:00:00', isRead: true,
});

describe('options de conversation', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {
    jest.clearAllMocks();
    jest.useFakeTimers();
  });
  afterEach(async () => {
    if (tree) await act(async () => tree.unmount());
    jest.useRealTimers();
  });

  it('recherche au-delà des 100 derniers messages avec un curseur stable', async () => {
    const recent = Array.from({length: 100}, (_, i) => message(`recent-${i}`, 'Récent'));
    jest.mocked(MessageService.getConversation)
      .mockResolvedValueOnce(recent)
      .mockResolvedValueOnce([message('older', 'Texte ancien à retrouver')]);
    await act(async () => {tree = create(<ConversationOptionsScreen />);});
    expect(MessageService.getConversation).toHaveBeenNthCalledWith(2, 'bob', recent[0].createdAt, recent[0].id);
    await act(async () => tree.root.findAllByType(TouchableOpacity).find(node =>
      node.props.accessibilityLabel === 'Rechercher dans les messages')!.props.onPress());
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('ancien'));
    expect(tree.root.findByType(FlatList).props.data).toEqual([
      expect.objectContaining({id: 'older', text: 'Texte ancien à retrouver'}),
    ]);
  });

  it('affiche les médias reçus et envoyés dans la même galerie', async () => {
    const received = message('received', '', 'https://example.test/received.png');
    const sent = {...message('sent', '', 'https://example.test/sent.png'), senderId: 'alice'};
    jest.mocked(MessageService.getConversation).mockResolvedValueOnce([received, sent]);
    await act(async () => {tree = create(<ConversationOptionsScreen />);});
    const list = tree.root.findByType(FlatList);
    expect(tree.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityRole === 'tab')
      .map(node => node.props.accessibilityLabel)).toEqual(['Médias', 'Rechercher dans les messages']);
    expect(list.props.numColumns).toBe(3);
    expect(list.props.data.map((item: {id: string}) => item.id)).toEqual(['sent', 'received']);
    expect(ConversationSettingsService.load).toHaveBeenCalledWith({scope: 'dm', targetId: 'bob'});
    let header!: ReactTestRenderer;
    let footer!: ReactTestRenderer;
    await act(async () => {
      header = create(list.props.ListHeaderComponent);
      footer = create(list.props.ListFooterComponent);
    });
    expect(JSON.stringify(header.toJSON())).not.toContain('Notifications');
    expect(JSON.stringify(footer.toJSON())).toContain('Notifications');
    await act(async () => {header.unmount(); footer.unmount();});
  });

  it('ouvre le message trouvé dans la conversation', async () => {
    jest.mocked(MessageService.getConversation).mockResolvedValueOnce([message('wanted', 'Rendez-vous demain')]);
    await act(async () => {tree = create(<ConversationOptionsScreen />);});
    await act(async () => tree.root.findAllByType(TouchableOpacity).find(node =>
      node.props.accessibilityLabel === 'Rechercher dans les messages')!.props.onPress());
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('demain'));
    const list = tree.root.findByType(FlatList);
    let row!: ReactTestRenderer;
    await act(async () => {row = create(list.props.renderItem({item: list.props.data[0]}));});
    await act(async () => row.root.findByProps({accessibilityLabel: 'Afficher le message dans la conversation'}).props.onPress());
    expect(MessageFocusService.consume('dm', 'bob')).toEqual({scope: 'dm', targetId: 'bob', messageId: 'wanted'});
    expect(mockGoBack).toHaveBeenCalledTimes(1);
    await act(async () => row.unmount());
  });

  it('mémorise la réaction rapide de la conversation', async () => {
    await AsyncStorage.setItem('@current_user', JSON.stringify({id: 'alice'}));
    jest.mocked(MessageService.getConversation).mockResolvedValueOnce([]);
    expect(await QuickReactionService.get({scope: 'dm', targetId: 'bob'})).toBe('like');
    await act(async () => {tree = create(<ConversationOptionsScreen />);});
    let footer!: ReactTestRenderer;
    await act(async () => {footer = create(tree.root.findByType(FlatList).props.ListFooterComponent);});
    await act(async () => footer.root.findByProps({accessibilityLabel: 'Réaction rapide 🔥'}).props.onPress());
    expect(await QuickReactionService.get({scope: 'dm', targetId: 'bob'})).toBe('🔥');
    expect(await QuickReactionService.get({scope: 'group', targetId: 'bob'})).toBe('like');
    await act(async () => footer.unmount());
  });

  it.each([9, 10])('limite l’aperçu de %i médias à neuf et n’affiche le bouton que si nécessaire', async count => {
    const media = Array.from({length: count}, (_, i) => message(`photo-${i}`, 'Texte commun', `https://example.test/${i}.png`));
    jest.mocked(MessageService.getConversation).mockResolvedValueOnce(media);
    await act(async () => {tree = create(<ConversationOptionsScreen />);});
    const list = () => tree.root.findByType(FlatList);
    expect(list().props.data.map((item: {id: string}) => item.id)).toEqual(media.slice().reverse().slice(0, 9).map(item => item.id));
    const allButton = tree.root.findAll(node => node.props.children === `Tout afficher (${count})` && typeof node.props.onPress === 'function');
    expect(allButton).toHaveLength(count > 9 ? 1 : 0);
    if (count > 9) {
      await act(async () => allButton[0].props.onPress());
      expect(list().props.data).toHaveLength(count);
      const collapse = tree.root.findAll(node => node.props.children === 'Afficher moins' && typeof node.props.onPress === 'function')[0];
      await act(async () => collapse.props.onPress());
      expect(list().props.data).toHaveLength(9);
    }
    await act(async () => tree.root.findAllByType(TouchableOpacity)
      .find(node => node.props.accessibilityLabel === 'Rechercher dans les messages')!.props.onPress());
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('Texte commun'));
    expect(list().props.data).toHaveLength(count);
  });
});
