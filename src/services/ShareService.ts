import {DeviceEventEmitter, NativeModules, Platform} from 'react-native';
import OutboxService from './OutboxService';
import AuthService from './AuthService';
import AudioService from './AudioService';
import {ALLOWED_FILE_EXTENSIONS, MAX_ATTACHMENT_BYTES} from './MessageService';

export interface SharedFile {
  uri: string;
  mimeType: string;
  name: string;
  size: number;
}

export interface SharedContent {
  text: string | null;
  files: SharedFile[];
}

export type ShareTarget = {scope: 'dm' | 'group'; id: string};

interface NativeShare {
  getPendingShare(): Promise<SharedContent | null>;
  readImageBase64(uri: string): Promise<{base64: string; mime: string}>;
}

const native: NativeShare | undefined = NativeModules.GoodfriendsShare;

export const SHARE_RECEIVED_EVENT = 'GoodfriendsShareReceived';

const extensionOf = (name: string) => (name.includes('.') ? name.split('.').pop()!.toLowerCase() : '');

const isImage = (file: SharedFile) => file.mimeType.startsWith('image/');

// Retourne la raison pour laquelle le fichier ne peut pas être envoyé, ou null
export const getFileProblem = (file: SharedFile): string | null => {
  if (isImage(file)) return null;
  if (!ALLOWED_FILE_EXTENSIONS.includes(extensionOf(file.name))) {
    return `${file.name} : format non autorisé`;
  }
  if (file.size > MAX_ATTACHMENT_BYTES) {
    return `${file.name} : fichier trop volumineux (5 Mo maximum)`;
  }
  return null;
};

const ShareService = {
  isAvailable: Platform.OS === 'android' && !!native,

  /** Récupère (une seule fois) le contenu partagé en attente depuis une autre application. */
  async consumePending(): Promise<SharedContent | null> {
    if (!native) return null;
    try {
      return await native.getPendingShare();
    } catch {
      return null;
    }
  },

  subscribe(listener: () => void): () => void {
    const subscription = DeviceEventEmitter.addListener(SHARE_RECEIVED_EVENT, listener);
    return () => subscription.remove();
  },

  /**
   * Envoie le contenu partagé dans une conversation. Les messages sont placés dans la file d'envoi
   * (renvoyés automatiquement hors ligne). Lève une erreur listant les éléments refusés.
   */
  async send(target: ShareTarget, share: SharedContent): Promise<void> {
    const account = await AuthService.getCurrentUser();
    const senderName = account?.profile
      ? `${account.profile.firstName} ${account.profile.lastName}`.trim() || 'Moi'
      : 'Moi';
    const base = Date.now();
    let counter = 0;
    const nextId = () => `tmp-${base}-${counter++}`;
    const problems: string[] = [];

    const firstIsImage = share.files.length > 0 && isImage(share.files[0]);
    const text = share.text?.trim() || undefined;
    const captionOnFirstImage = !!text && firstIsImage;

    if (text && !captionOnFirstImage) {
      await OutboxService.send({
        id: nextId(), scope: target.scope, kind: 'text', targetId: target.id,
        payload: {text, senderName},
      });
    }

    for (let i = 0; i < share.files.length; i++) {
      const file = share.files[i];
      const problem = getFileProblem(file);
      if (problem) {
        problems.push(problem);
        continue;
      }
      try {
        if (isImage(file)) {
          if (!native) throw new Error("Images non prises en charge sur cet appareil");
          const image = await native.readImageBase64(file.uri);
          await OutboxService.send({
            id: nextId(), scope: target.scope, kind: 'photo', targetId: target.id,
            payload: {
              base64: image.base64, mime: image.mime, senderName,
              text: i === 0 && captionOnFirstImage ? text : undefined,
            },
          });
        } else {
          const base64 = await AudioService.readBase64(file.uri, MAX_ATTACHMENT_BYTES);
          await OutboxService.send({
            id: nextId(), scope: target.scope, kind: 'attachment', targetId: target.id,
            payload: {attachKind: 'file', base64, fileName: file.name, size: file.size > 0 ? file.size : undefined, senderName},
          });
        }
      } catch (e: any) {
        problems.push(`${file.name} : ${e?.response?.data?.message || e?.message || "envoi impossible"}`);
      }
    }

    if (problems.length > 0) {
      throw new Error(problems.join('\n'));
    }
  },
};

export default ShareService;
