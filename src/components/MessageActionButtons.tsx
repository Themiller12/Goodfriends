import React from 'react';
import {Alert, Text, View, TouchableOpacity, StyleSheet} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import MessageActionsService, {MessageContent} from '../services/MessageActionsService';
import {Neutral, Semantic} from '../theme/designSystem';
import {useTheme} from '../context/ThemeContext';

interface Props {
  content: MessageContent;
  onReply: () => void;
  onDelete?: () => void;
  onClose: () => void | Promise<void>;
}

const MessageActionButtons: React.FC<Props> = ({content, onReply, onDelete, onClose}) => {
  const {theme} = useTheme();
  const perform = async (action: 'share' | 'save') => {
    await onClose();
    try {
      if (action === 'share') await MessageActionsService.share(content);
      else {
        await MessageActionsService.savePhoto(content);
        Alert.alert('Photo enregistrée', 'La photo est disponible dans votre galerie.');
      }
    } catch (error) {
      console.error('[MessageActions] Action impossible:', error);
      Alert.alert('Erreur', error instanceof Error ? error.message : 'Action impossible');
    }
  };
  return (
    <View style={s.row}>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Répondre" style={s.button} onPress={async () => {await onClose(); onReply();}}>
        <MaterialIcons name="reply" size={26} color={theme.primary} />
        <Text style={s.label}>Répondre</Text>
      </TouchableOpacity>
      <TouchableOpacity accessibilityRole="button" accessibilityLabel="Partager" style={s.button} onPress={() => perform('share')}>
        <MaterialIcons name="share" size={24} color={theme.primary} />
        <Text style={s.label}>Partager</Text>
      </TouchableOpacity>
      {!!content.text && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Copier le texte" style={s.button} onPress={async () => {
          await onClose();
          MessageActionsService.copy(content.text);
          Alert.alert('Texte copié', 'Le texte a été copié dans le presse-papiers.');
        }}>
          <MaterialIcons name="content-copy" size={24} color={theme.primary} />
          <Text style={s.label}>Copier le texte</Text>
        </TouchableOpacity>
      )}
      {!!content.photoUri && (
        <TouchableOpacity accessibilityRole="button" accessibilityLabel="Télécharger la photo" style={s.button} onPress={() => perform('save')}>
          <MaterialIcons name="file-download" size={26} color={theme.primary} />
          <Text style={s.label}>Télécharger la photo</Text>
        </TouchableOpacity>
      )}
      {onDelete && <TouchableOpacity accessibilityRole="button" accessibilityLabel="Supprimer le message"
        style={s.button} onPress={async () => {await onClose(); onDelete();}}>
        <MaterialIcons name="delete-outline" size={26} color={Semantic.error} />
        <Text style={[s.label, {color: Semantic.error}]}>Supprimer le message</Text>
      </TouchableOpacity>}
    </View>
  );
};
const s = StyleSheet.create({
  row: {width: '100%'},
  button: {minHeight: 54, flexDirection: 'row', alignItems: 'center', gap: 16, paddingHorizontal: 12},
  label: {fontSize: 16, color: Neutral[800]},
});
export default MessageActionButtons;
