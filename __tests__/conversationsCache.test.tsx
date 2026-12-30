import React from 'react';
import {FlatList, TextInput} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import ConversationsScreen from '../src/screens/ConversationsScreen';
import CacheService from '../src/services/CacheService';
import MessageService from '../src/services/MessageService';
import {Conversation} from '../src/services/MessageService';

jest.mock('@react-navigation/native', () => ({
  useNavigation: () => ({navigate: jest.fn()}),
  useFocusEffect: (callback: () => void) => require('react').useEffect(callback, [callback]),
}));
jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {background: '#fff', primary: '#123'}})}));
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/MessagesLoading', () => 'MessagesLoading');
jest.mock('../src/components/OnlineIndicator', () => 'OnlineIndicator');
jest.mock('../src/services/MessageService', () => ({getConversations: jest.fn()}));
jest.mock('../src/services/GroupChatService', () => ({getAll: jest.fn().mockResolvedValue([])}));
jest.mock('../src/services/StorageService', () => ({getContacts: jest.fn().mockResolvedValue([])}));
jest.mock('../src/services/FriendRequestService', () => ({}));
jest.mock('../src/services/OnlineStatusService', () => ({getStatuses: jest.fn().mockResolvedValue({})}));
jest.mock('../src/services/CacheService', () => ({getCachedConversationList: jest.fn(), cacheConversationList: jest.fn().mockResolvedValue(undefined)}));

const conversation: Conversation = {
  otherUserId: 'bob', otherUserEmail: 'bob@example.test', otherUserFirstName: 'Bob',
  otherUserLastName: null, otherUserPhone: null, lastMessage: 'Bonjour',
  lastMessageTime: '2026-11-29 10:00:00', unreadCount: 0, isMutual: true,
};

describe('affichage immédiat des conversations en cache', () => {
  let tree: ReactTestRenderer;
  beforeEach(() => {jest.clearAllMocks(); jest.useFakeTimers();});
  afterEach(async () => {if (tree) await act(async () => tree.unmount()); jest.useRealTimers();});

  it('affiche la liste et conserve le filtre quand le réseau répond plus tard', async () => {
    let resolve!: (value: Conversation[]) => void;
    jest.mocked(CacheService.getCachedConversationList).mockResolvedValueOnce({conversations: [conversation], groups: [], contacts: []});
    jest.mocked(MessageService.getConversations).mockReturnValueOnce(new Promise(done => {resolve = done;}));
    await act(async () => {tree = create(<ConversationsScreen />);});
    expect(tree.root.findByType(FlatList).props.data[0].conv).toEqual(conversation);
    await act(async () => tree.root.findByType(TextInput).props.onChangeText('Alice'));
    expect(tree.root.findByType(FlatList).props.data).toEqual([]);
    await act(async () => resolve([conversation, {...conversation, otherUserId: 'alice', otherUserFirstName: 'Alice'}]));
    expect(tree.root.findByType(FlatList).props.data.map((item: {conv: Conversation}) => item.conv.otherUserId)).toEqual(['alice']);
  });

  it('restaure une liste vide valide sans attendre le réseau', async () => {
    jest.mocked(CacheService.getCachedConversationList).mockResolvedValueOnce({conversations: [], groups: [], contacts: []});
    jest.mocked(MessageService.getConversations).mockReturnValueOnce(new Promise(() => {}));
    await act(async () => {tree = create(<ConversationsScreen />);});
    expect(tree.root.findByType(FlatList).props.data).toEqual([]);
  });
});
