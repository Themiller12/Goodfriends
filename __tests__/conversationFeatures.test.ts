import AsyncStorage from '@react-native-async-storage/async-storage';
import {CameraRoll} from '@react-native-camera-roll/camera-roll';
import BlobUtil from 'react-native-blob-util';
import Share from 'react-native-share';
import ApiClient from '../src/services/ApiClient';
import CacheService from '../src/services/CacheService';
import ConversationSettingsService, {isMutedUntil} from '../src/services/ConversationSettingsService';
import MessageService, {Message} from '../src/services/MessageService';
import MessageActionsService, {messageContent} from '../src/services/MessageActionsService';
import {GroupMessage} from '../src/types';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('../src/services/ApiClient', () => ({get: jest.fn(), put: jest.fn()}));
jest.mock('../src/services/NotificationService', () => ({}));
jest.mock('../src/services/E2EEService', () => ({}));
jest.mock('../src/services/GroupChatService', () => ({getAttachmentLink: jest.fn()}));
jest.mock('@react-native-clipboard/clipboard', () => ({setString: jest.fn()}));
jest.mock('@react-native-camera-roll/camera-roll', () => ({CameraRoll: {save: jest.fn()}}));
jest.mock('react-native-share', () => ({open: jest.fn()}));
jest.mock('react-native-blob-util', () => ({
  config: jest.fn().mockReturnThis(),
  fetch: jest.fn(),
  fs: {
    dirs: {CacheDir: '/cache'}, writeFile: jest.fn(), readFile: jest.fn().mockResolvedValue('aW1hZ2U='),
    exists: jest.fn().mockResolvedValue(true), unlink: jest.fn().mockResolvedValue(undefined), mv: jest.fn(),
  },
}));

const dm = (patch: Partial<Message> = {}): Message => ({
  id: 'message-1', senderId: 'alice', receiverId: 'bob', message: 'Bonjour',
  isRead: true, createdAt: '2026-11-29 10:00:00', ...patch,
});
const groupPhoto: GroupMessage = {
  id: 'photo-1', senderId: 'bob', senderName: 'Bob', text: 'Une photo',
  imageMime: 'image/png', imageBase64: 'aW1hZ2U=', createdAt: '2026-11-29 10:00:00',
};

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await AsyncStorage.setItem('@current_user', JSON.stringify({id: 'alice'}));
});

describe('cache de la liste des conversations', () => {
  it('restaure aussi une liste vide sans attendre une réponse réseau', async () => {
    const snapshot = {conversations: [], groups: [], contacts: []};
    await CacheService.cacheConversationList(snapshot);
    expect(await CacheService.getCachedConversationList()).toEqual(snapshot);
    expect(ApiClient.get).not.toHaveBeenCalled();
  });

  it("n'affiche pas le cache d'un autre compte", async () => {
    await CacheService.cacheConversationList({conversations: [], groups: [], contacts: []});
    await AsyncStorage.setItem('@current_user', JSON.stringify({id: 'bob'}));
    expect(await CacheService.getCachedConversationList()).toBeNull();
  });
});

describe('notifications par conversation', () => {
  it('expire exactement à la date prévue et conserve la sourdine sans limite', () => {
    expect(isMutedUntil(1001, 1000)).toBe(true);
    expect(isMutedUntil(1000, 1000)).toBe(false);
    expect(isMutedUntil(0, 1000)).toBe(false);
    expect(isMutedUntil(-1, 1000)).toBe(true);
  });

  it.each(['1h', '6h', '24h', 'forever', 'off'] as const)('enregistre la durée %s confirmée par le serveur', async duration => {
    jest.mocked(ApiClient.put).mockResolvedValue({success: true, data: {mutedUntil: duration === 'off' ? 0 : -1}});
    const target = {scope: 'dm' as const, targetId: 'bob'};
    await ConversationSettingsService.setMute(target, duration);
    expect(ApiClient.put).toHaveBeenCalledWith('/conversation_settings.php', {...target, duration});
    expect(await ConversationSettingsService.isMuted(target)).toBe(duration !== 'off');
    expect(await ConversationSettingsService.isMuted({scope: 'group', targetId: 'bob'})).toBe(false);
    await AsyncStorage.setItem('@current_user', JSON.stringify({id: 'bob'}));
    expect(await ConversationSettingsService.isMuted(target)).toBe(false);
  });

  it('ne confirme pas la sourdine si le serveur refuse la modification', async () => {
    jest.mocked(ApiClient.put).mockRejectedValueOnce(new Error('Réseau indisponible'));
    const target = {scope: 'group' as const, targetId: 'g1'};
    await expect(ConversationSettingsService.setMute(target, '1h')).rejects.toThrow('Réseau indisponible');
    expect(await ConversationSettingsService.isMuted(target)).toBe(false);
  });
});

describe('historique et médias', () => {
  it('utilise un curseur date + identifiant pour ne pas perdre les messages à la même seconde', async () => {
    jest.mocked(ApiClient.get).mockResolvedValueOnce({data: [dm()]});
    const result = await MessageService.getConversation('bob', '2026-11-29 10:00:00', 'message-2');
    expect(ApiClient.get).toHaveBeenCalledWith(
      '/messages.php?action=conversation&otherUserId=bob&before=2026-11-29%2010%3A00%3A00&beforeId=message-2',
    );
    expect(result).toEqual([dm()]);
  });

  it('partage le contenu de la photo de groupe, pas son lien ni un jeton', async () => {
    await MessageActionsService.share(messageContent(groupPhoto));
    expect(Share.open).toHaveBeenCalledWith(expect.objectContaining({
      url: 'data:image/png;base64,aW1hZ2U=', message: 'Une photo', failOnCancel: false,
    }));
    expect(BlobUtil.fs.unlink).toHaveBeenCalled();
  });

  it('enregistre la photo dans la galerie et nettoie le fichier temporaire', async () => {
    await MessageActionsService.savePhoto(messageContent(groupPhoto));
    expect(CameraRoll.save).toHaveBeenCalledWith(expect.stringMatching(/^file:\/\/.*\.png$/), {type: 'photo', album: 'Goodfriends'});
    expect(BlobUtil.fs.unlink).toHaveBeenCalledWith(expect.stringMatching(/\.png$/));
  });

  it('ne partage pas une réponse HTTP en erreur comme une photo', async () => {
    jest.mocked(ApiClient.get).mockResolvedValueOnce({data: {url: 'https://example.test/signed-photo'}});
    jest.mocked(BlobUtil.fetch).mockResolvedValueOnce({info: () => ({status: 403, headers: {}})} as Awaited<ReturnType<typeof BlobUtil.fetch>>);
    await expect(MessageActionsService.share(messageContent(dm({photoUrl: 'https://example.test/private-photo'})))).rejects.toThrow('Téléchargement impossible');
    expect(Share.open).not.toHaveBeenCalled();
    expect(CameraRoll.save).not.toHaveBeenCalled();
    expect(BlobUtil.fs.unlink).toHaveBeenCalled();
  });
});
