import React from 'react';
import {FlatList, Keyboard, StyleSheet, Text, TextInput, TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import ChatScreen from '../src/screens/ChatScreen';
import GroupChatScreen from '../src/screens/GroupChatScreen';
import MessageContextMenu from '../src/components/MessageContextMenu';
import MessageService, {Message} from '../src/services/MessageService';
import GroupChatService from '../src/services/GroupChatService';
import {GroupChat, GroupMessage} from '../src/types';

const mockKeyboardListeners = new Map<string, () => void>();
const mockNavigation = {goBack: jest.fn(), navigate: jest.fn()};
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('@react-navigation/native', () => ({
  useNavigation: () => mockNavigation,
  useRoute: () => ({params: {otherUserId: 'bob', otherUserFirstName: 'Bob', groupId: 'group'}}),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-keyboard-controller', () => ({
  KeyboardAvoidingView: 'KeyboardAvoidingView',
  KeyboardEvents: {addListener: (name: string, callback: () => void) => {
    mockKeyboardListeners.set(name, callback);
    return {remove: () => mockKeyboardListeners.delete(name)};
  }},
}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('react-native-paper', () => ({Text: require('react-native').Text, ActivityIndicator: 'ActivityIndicator'}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('react-native-image-picker', () => ({}));
jest.mock('@react-native-documents/picker', () => ({}));
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7', background: '#fff'}})}));
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ZoomableView', () => 'ZoomableView');
jest.mock('../src/components/MessagesLoading', () => 'MessagesLoading');
jest.mock('../src/components/AuthImage', () => 'AuthImage');
jest.mock('../src/components/LinkedText', () => ({LinkedText: 'LinkedText', LinkPreviewCard: 'LinkPreviewCard'}));
jest.mock('../src/components/AttachmentBubbles', () => ({VoiceMessage: 'VoiceMessage', FileMessage: 'FileMessage'}));
jest.mock('../src/services/MessageService', () => ({
  getConversation: jest.fn(), checkFriendship: jest.fn().mockResolvedValue(true),
  markAsRead: jest.fn().mockResolvedValue(undefined), reactToMessage: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('../src/services/GroupChatService', () => ({
  getById: jest.fn(), getMembersLabel: jest.fn().mockReturnValue('0 membre'),
  getMessagesPage: jest.fn(), reactToMessage: jest.fn().mockResolvedValue([]),
}));
jest.mock('../src/services/AuthService', () => ({
  getCurrentUser: jest.fn().mockResolvedValue({id: 'alice', profile: {firstName: 'Alice', lastName: ''}}),
}));
jest.mock('../src/services/StorageService', () => ({getContacts: jest.fn().mockResolvedValue([])}));
jest.mock('../src/services/OnlineStatusService', () => ({getStatuses: jest.fn().mockResolvedValue({})}));
jest.mock('../src/services/AppState', () => ({setCurrentOpenChat: jest.fn()}));
jest.mock('../src/services/NotificationService', () => ({
  clearMessageNotifications: jest.fn().mockResolvedValue(undefined), clearGroupNotifications: jest.fn(),
}));
jest.mock('../src/services/AudioService', () => ({
  onProgress: () => ({remove: jest.fn()}), onEnd: () => ({remove: jest.fn()}),
  onError: () => ({remove: jest.fn()}), onRecordingLimit: () => ({remove: jest.fn()}), stop: jest.fn(),
}));
jest.mock('../src/services/OutboxService', () => ({
  ensureLoaded: jest.fn().mockResolvedValue(undefined), getPending: jest.fn().mockReturnValue([]),
  subscribe: jest.fn().mockReturnValue(jest.fn()), flush: jest.fn(),
}));
jest.mock('../src/services/MessageActionsService', () => ({
  messageContent: (m: Message | GroupMessage) => ({
    id: m.id, scope: 'message' in m ? 'dm' : 'group', text: 'message' in m ? m.message : m.text,
    createdAt: m.createdAt, senderId: m.senderId,
  }),
}));

const dm: Message = {
  id: 'message', senderId: 'bob', receiverId: 'alice', message: 'Bonjour', isRead: true,
  createdAt: '2026-11-29 10:00:00', reactions: [], photoUrl: 'https://example.test/photo.png',
};
const groupMessage: GroupMessage = {
  id: 'message', senderId: 'bob', senderName: 'Bob', text: 'Bonjour',
  createdAt: dm.createdAt, reactions: [], imageBase64: 'aGVsbG8=', imageMime: 'image/png',
};
const group: GroupChat = {
  id: 'group', name: 'Groupe', members: [], messages: [groupMessage], messagesLoaded: true,
  createdAt: dm.createdAt, updatedAt: dm.createdAt,
};
let tree: ReactTestRenderer;
beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockKeyboardListeners.clear();
  await AsyncStorage.clear();
  jest.spyOn(Keyboard, 'dismiss').mockImplementation(() => {});
  jest.spyOn(FlatList.prototype, 'scrollToOffset').mockImplementation(() => {});
  jest.mocked(MessageService.getConversation).mockResolvedValue([dm]);
  jest.mocked(GroupChatService.getById).mockResolvedValue(group);
});
afterEach(async () => {if (tree) await act(async () => tree.unmount()); jest.restoreAllMocks(); jest.useRealTimers();});

it.each([['privé', ChatScreen], ['groupe', GroupChatScreen]] as const)(
  'permet les interactions clavier ouvert et garde les sept boutons sur une ligne en %s', async (scope, Screen) => {
    await act(async () => {tree = create(<Screen />);});
    expect(tree.root.findByType(FlatList).props.keyboardShouldPersistTaps).toBe('handled');
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('Brouillon conservé'));
    act(() => {mockKeyboardListeners.get('keyboardDidShow')?.();});
    const messageButtons = () => tree.root.findAllByType(TouchableOpacity)
      .filter(node => typeof node.props.onLongPress === 'function');
    await act(async () => messageButtons()[0].props.onLongPress({nativeEvent: {pageY: 300}}));
    expect(Keyboard.dismiss).toHaveBeenCalledTimes(1);
    expect(tree.root.findByType(TextInput).props.value).toBe('Brouillon conservé');
    const popup = tree.root.findAll(node => node.type === ('Modal' as React.ElementType)).find(node => node.props.visible)!;
    const row = popup.findAllByType(TouchableOpacity).find(node => StyleSheet.flatten(node.props.style)?.flexWrap === 'nowrap')!;
    const controls = row.findAllByType(TouchableOpacity).filter(node => node !== row);
    expect(controls).toHaveLength(7);
    for (const control of controls) {
      expect(StyleSheet.flatten(control.props.style)).toEqual(expect.objectContaining({flex: 1, minWidth: 0}));
    }
    for (const reaction of controls.slice(0, 6)) {
      expect(reaction.findByType(Text).props.numberOfLines).toBe(1);
      expect(reaction.findByType(Text).props.adjustsFontSizeToFit).toBe(true);
    }
    await act(async () => controls[0].props.onPress());
    if (scope === 'privé') expect(MessageService.reactToMessage).toHaveBeenCalledWith('message', 'love');
    else expect(GroupChatService.reactToMessage).toHaveBeenCalledWith('group', 'message', 'alice', 'love');
    expect(tree.root.findByType(MessageContextMenu).props.content).toBeNull();
    act(() => {mockKeyboardListeners.get('keyboardDidShow')?.();});
    await act(async () => messageButtons()[1].props.onPress());
    expect(tree.root.findAll(node => node.type === ('Modal' as React.ElementType) && node.props.visible)).toHaveLength(1);
    expect(tree.root.findByType(TextInput).props.value).toBe('Brouillon conservé');
  },
);

it.each([
  ['privé', ChatScreen, '@quick_reaction_alice_dm_bob', 'love'],
  ['groupe', GroupChatScreen, '@quick_reaction_alice_group_group', '🔥'],
] as const)('un double toucher envoie la réaction rapide choisie en %s', async (scope, Screen, key, reaction) => {
  await AsyncStorage.setItem('@current_user', JSON.stringify({id: 'alice'}));
  await AsyncStorage.setItem(key, reaction);
  await act(async () => {tree = create(<Screen />);});
  await act(async () => {});
  const messageButton = () => tree.root.findAllByType(TouchableOpacity).find(node => typeof node.props.onLongPress === 'function')!;
  await act(async () => {messageButton().props.onPress(); messageButton().props.onPress();});
  if (scope === 'privé') expect(MessageService.reactToMessage).toHaveBeenCalledWith('message', reaction);
  else expect(GroupChatService.reactToMessage).toHaveBeenCalledWith('group', 'message', 'alice', reaction);
});

it('charge les messages de groupe par pages avec un bouton « Charger les messages antérieurs »', async () => {
  const page = Array.from({length: 50}, (_, i) => ({...groupMessage, id: `recent-${i}`, text: `Récent ${i}`}));
  jest.mocked(GroupChatService.getById).mockResolvedValue({...group, messages: page});
  jest.mocked(GroupChatService.getMessagesPage).mockResolvedValueOnce([{...groupMessage, id: 'older', text: 'Ancien'}]);
  await act(async () => {tree = create(<GroupChatScreen />);});
  await act(async () => {});
  const footer = () => tree.root.findByType(FlatList).props.ListFooterComponent;
  expect(footer()).not.toBeNull();
  let button!: ReactTestRenderer;
  await act(async () => {button = create(footer());});
  await act(async () => button.root.findByType(TouchableOpacity).props.onPress());
  expect(GroupChatService.getMessagesPage).toHaveBeenCalledWith('group', page[0].createdAt, 'recent-0');
  expect(tree.root.findByType(FlatList).props.data).toHaveLength(51);
  expect(tree.root.findByType(FlatList).props.ListFooterComponent).toBeNull();
  await act(async () => button.unmount());
});

