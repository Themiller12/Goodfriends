import {PermissionsAndroid, Platform} from 'react-native';
import Clipboard from '@react-native-clipboard/clipboard';
import {CameraRoll} from '@react-native-camera-roll/camera-roll';
import BlobUtil from 'react-native-blob-util';
import Share from 'react-native-share';
import MessageService, {Message} from './MessageService';
import GroupChatService from './GroupChatService';
import {GroupMessage} from '../types';

export interface MessageContent {
  id: string;
  scope: 'dm' | 'group';
  text: string;
  photoUri?: string;
  attachmentType?: 'voice' | 'file' | null;
  attachmentName?: string | null;
  createdAt: string;
  senderId: string;
}

export function messageContent(message: Message | GroupMessage): MessageContent {
  const dm = 'message' in message;
  return {
    id: message.id,
    scope: dm ? 'dm' : 'group',
    text: dm ? message.message ?? '' : message.text,
    photoUri: dm ? message.photoUrl ?? undefined
      : message.imageBase64 ? `data:${message.imageMime || 'image/jpeg'};base64,${message.imageBase64}` : undefined,
    attachmentType: message.attachmentType,
    attachmentName: message.attachmentName,
    createdAt: message.createdAt,
    senderId: message.senderId,
  };
}

class MessageActionsService {
  copy(text: string) {
    Clipboard.setString(text);
  }

  private async withMedia<T>(content: MessageContent, action: (path: string, mime: string) => Promise<T>): Promise<T> {
    const path = `${BlobUtil.fs.dirs.CacheDir}/message-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    try {
      let mime: string;
      if (content.photoUri?.startsWith('data:')) {
        const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(content.photoUri);
        if (!match) throw new Error('Image invalide');
        mime = match[1];
        await BlobUtil.fs.writeFile(path, match[2], 'base64');
      } else {
        const url = content.photoUri
          ? await MessageService.getPhotoLink(content.id)
          : content.scope === 'dm'
            ? await MessageService.getAttachmentLink(content.id)
            : await GroupChatService.getAttachmentLink(content.id);
        const result = await BlobUtil.config({path}).fetch('GET', url);
        const info = result.info();
        if (info.status < 200 || info.status >= 300) throw new Error('Téléchargement impossible');
        const headers: Record<string, string> = info.headers;
        mime = Object.entries(headers).find(([key]) => key.toLowerCase() === 'content-type')?.[1]?.split(';')[0]
          || 'application/octet-stream';
      }
      if (content.photoUri && !mime.startsWith('image/')) throw new Error('Format de photo invalide');
      return await action(path, mime);
    } finally {
      if (await BlobUtil.fs.exists(path)) {
        await BlobUtil.fs.unlink(path).catch(error => console.error('[MessageActions] Nettoyage impossible:', error));
      }
    }
  }

  async share(content: MessageContent): Promise<void> {
    if (!content.photoUri && !content.attachmentType) {
      await Share.open({message: content.text, failOnCancel: false});
      return;
    }
    await this.withMedia(content, async (path, mime) => {
      const base64 = await BlobUtil.fs.readFile(path, 'base64');
      await Share.open({
        message: content.text,
        url: `data:${mime};base64,${base64}`,
        filename: content.attachmentName || `Goodfriends-${content.id}`,
        type: mime,
        failOnCancel: false,
        useInternalStorage: true,
      });
    });
  }

  async savePhoto(content: MessageContent): Promise<void> {
    if (!content.photoUri) throw new Error('Ce message ne contient pas de photo');
    if (Platform.OS === 'android' && Platform.Version < 29) {
      const permission = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE);
      if (permission !== PermissionsAndroid.RESULTS.GRANTED) throw new Error("Autorisez l'enregistrement des photos");
    }
    await this.withMedia(content, async (path, mime) => {
      const extension = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
      const imagePath = `${path}.${extension}`;
      await BlobUtil.fs.mv(path, imagePath);
      try {
        await CameraRoll.save(`file://${imagePath}`, {type: 'photo', album: 'Goodfriends'});
      } finally {
        await BlobUtil.fs.unlink(imagePath).catch(error => console.error('[MessageActions] Nettoyage impossible:', error));
      }
    });
  }
}

export default new MessageActionsService();
