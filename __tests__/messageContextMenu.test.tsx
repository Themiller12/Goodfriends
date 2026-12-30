import React from 'react';
import {Platform, TouchableOpacity} from 'react-native';
import {act, create, ReactTestRenderer} from 'react-test-renderer';
import MessageContextMenu from '../src/components/MessageContextMenu';
import MessageActionsService, {MessageContent} from '../src/services/MessageActionsService';

jest.mock('react-native-safe-area-context', () => ({useSafeAreaInsets: () => ({top: 0, bottom: 0})}));
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7'}})}));
jest.mock('../src/services/MessageActionsService', () => ({
  share: jest.fn().mockResolvedValue(undefined), savePhoto: jest.fn().mockResolvedValue(undefined), copy: jest.fn(),
}));

const content: MessageContent = {
  id: 'message', scope: 'group', text: 'Bonjour', photoUri: 'data:image/png;base64,aGVsbG8=',
  senderId: 'me', createdAt: '2026-11-29 10:00:00',
};
let tree: ReactTestRenderer;
const button = (label: string) => tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === label)!;
const modals = () => tree.root.findAll(node => node.type === ('Modal' as React.ElementType));
beforeEach(() => {jest.clearAllMocks(); jest.replaceProperty(Platform, 'OS', 'android');});
afterEach(async () => {if (tree) await act(async () => tree.unmount()); jest.restoreAllMocks();});

it('sépare les actions des réactions et conserve la réponse ainsi que la suppression autorisée', async () => {
  const onReply = jest.fn();
  const onDelete = jest.fn();
  const onClose = jest.fn();
  await act(async () => {tree = create(<MessageContextMenu content={content} position={200}
    reactions={<TouchableOpacity accessibilityLabel="Réaction" />} onClose={onClose} onReply={onReply} onDelete={onDelete} />);});
  expect(modals().map(node => node.props.visible)).toEqual([true, false]);
  expect(modals()[0].findAllByProps({accessibilityLabel: 'Partager'})).toHaveLength(0);
  await act(async () => button('Actions du message').props.onPress());
  expect(modals().map(node => node.props.visible)).toEqual([false, true]);
  expect(modals()[1].findAllByProps({accessibilityLabel: 'Réaction'})).toHaveLength(0);
  expect(button('Copier le texte')).toBeDefined();
  expect(button('Télécharger la photo')).toBeDefined();
  await act(async () => button('Répondre').props.onPress());
  expect(onClose).toHaveBeenCalled();
  expect(onReply).toHaveBeenCalled();
  await act(async () => button('Supprimer le message').props.onPress());
  expect(onDelete).toHaveBeenCalled();
});

it('ne propose pas de suppression sans permission ni de copie pour une photo sans texte', async () => {
  await act(async () => {tree = create(<MessageContextMenu content={{...content, text: ''}} position={200}
    reactions={null} onClose={jest.fn()} onReply={jest.fn()} />);});
  await act(async () => button('Actions du message').props.onPress());
  expect(button('Supprimer le message')).toBeUndefined();
  expect(button('Copier le texte')).toBeUndefined();
  expect(button('Télécharger la photo')).toBeDefined();
});

it('attend la fermeture iOS de chaque modale avant d’ouvrir la suivante ou le partage natif', async () => {
  jest.replaceProperty(Platform, 'OS', 'ios');
  const Harness = () => {
    const [selected, setSelected] = React.useState<MessageContent | null>(content);
    return <MessageContextMenu content={selected} position={200} reactions={null}
      onClose={() => setSelected(null)} onReply={jest.fn()} />;
  };
  await act(async () => {tree = create(<Harness />);});
  await act(async () => button('Actions du message').props.onPress());
  expect(modals().map(node => node.props.visible)).toEqual([false, false]);
  await act(async () => modals()[0].props.onDismiss());
  expect(modals().map(node => node.props.visible)).toEqual([false, true]);
  act(() => {button('Partager').props.onPress();});
  expect(MessageActionsService.share).not.toHaveBeenCalled();
  expect(modals().map(node => node.props.visible)).toEqual([false, false]);
  await act(async () => modals()[1].props.onDismiss());
  expect(MessageActionsService.share).toHaveBeenCalledWith(content);
});
