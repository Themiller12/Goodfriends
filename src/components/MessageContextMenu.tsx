import React, {useEffect, useRef, useState} from 'react';
import {Keyboard, Platform, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import {useSafeAreaInsets} from 'react-native-safe-area-context';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import ModalCloseButton from './ModalCloseButton';
import MessageActionButtons from './MessageActionButtons';
import {MessageContent} from '../services/MessageActionsService';
import {Neutral, Radius, Shadow, Spacing} from '../theme/designSystem';
import {useTheme} from '../context/ThemeContext';

interface Props {
  content: MessageContent | null;
  position: number;
  reactions: React.ReactNode;
  onClose: () => void;
  onReply: () => void;
  onDelete?: () => void;
}

const MessageContextMenu: React.FC<Props> = ({content, position, reactions, onClose, onReply, onDelete}) => {
  const {theme} = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'reactions' | 'closing' | 'actions'>('reactions');
  const afterDismiss = useRef<(() => void) | null>(null);
  useEffect(() => {
    setMode('reactions');
    if (content?.id !== undefined) Keyboard.dismiss();
  }, [content?.id]);

  const closeActions = (): void | Promise<void> => {
    if (Platform.OS !== 'ios') {onClose(); return;}
    // Les feuilles natives (partage, alertes) attendent la fin de la modale iOS.
    return new Promise<void>(resolve => {
      afterDismiss.current = resolve;
      onClose();
    });
  };

  return <>
    <Modal visible={!!content && mode === 'reactions'} transparent animationType="fade"
      onRequestClose={onClose}
      onDismiss={() => {if (content && mode === 'closing') setMode('actions');}}>
      <TouchableOpacity style={s.overlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} onPress={() => {}}
          style={[s.reactions, {top: Math.max(insets.top + 64, position - 70)}]}>
          {reactions}
          <TouchableOpacity accessibilityRole="button" accessibilityLabel="Actions du message"
            style={[s.more, {backgroundColor: theme.primary + '12'}]}
            onPress={() => setMode(Platform.OS === 'ios' ? 'closing' : 'actions')}>
            <MaterialIcons name="more-horiz" size={26} color={theme.primary} />
          </TouchableOpacity>
        </TouchableOpacity>
        <ModalCloseButton accessibilityLabel="Fermer les réactions" onPress={onClose}
          style={[s.close, {top: insets.top + 12}]} />
      </TouchableOpacity>
    </Modal>
    <Modal visible={!!content && mode === 'actions'} transparent animationType="slide"
      onRequestClose={onClose} onDismiss={() => {
        afterDismiss.current?.();
        afterDismiss.current = null;
      }}>
      <TouchableOpacity style={s.actionsOverlay} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity activeOpacity={1} onPress={() => {}}
          style={[s.sheet, {paddingBottom: insets.bottom + Spacing.base}]}>
          <View style={s.handle} />
          <View style={s.header}>
            <Text style={s.title}>Actions du message</Text>
            <ModalCloseButton accessibilityLabel="Fermer les actions" onPress={onClose} />
          </View>
          {content && <MessageActionButtons content={content} onReply={onReply} onDelete={onDelete} onClose={closeActions} />}
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  </>;
};

const s = StyleSheet.create({
  overlay: {...StyleSheet.absoluteFillObject},
  close: {position: 'absolute', right: 16},
  reactions: {position: 'absolute', left: 16, right: 16, flexDirection: 'row', flexWrap: 'nowrap',
    alignItems: 'center', justifyContent: 'center', backgroundColor: Neutral[0], borderRadius: Radius.xxl,
    padding: Spacing.sm, ...Shadow.lg},
  more: {flex: 1, minWidth: 0, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center'},
  actionsOverlay: {flex: 1, justifyContent: 'flex-end'},
  sheet: {backgroundColor: Neutral[0], borderTopLeftRadius: Radius.xxl, borderTopRightRadius: Radius.xxl,
    paddingHorizontal: Spacing.base, paddingTop: Spacing.md},
  handle: {width: 36, height: 4, borderRadius: 2, backgroundColor: Neutral[300], alignSelf: 'center', marginBottom: Spacing.base},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: Spacing.md, marginBottom: Spacing.sm},
  title: {fontSize: 18, fontWeight: '700', color: Neutral[800]},
});
export default MessageContextMenu;
