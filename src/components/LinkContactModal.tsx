import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing} from '../theme/designSystem';
import {LINK_REASON_LABELS, LinkCandidate} from '../utils/friendLinking';

interface Props {
  visible: boolean;
  personName: string;
  candidates: LinkCandidate[];
  // Contact choisi, ou null pour créer un nouveau contact
  onChoose: (contactId: string | null) => void;
  // Fermeture sans choix : l'action en cours est abandonnée
  onClose: () => void;
}

// Un contact déjà créé correspond peut-être à l'utilisateur GoodFriends : le relier évite un doublon.
const LinkContactModal: React.FC<Props> = ({visible, personName, candidates, onChoose, onClose}) => {
  const {theme} = useTheme();
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    if (visible) setSelected(candidates[0]?.contact.id ?? null);
  }, [visible, candidates]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={S.overlay}>
        <View style={S.sheet}>
          <View style={S.header}>
            <View style={{flex: 1}}>
              <Text style={S.title}>Relier à un contact existant ?</Text>
              <Text style={S.subtitle}>
                {personName} correspond peut-être à un contact déjà créé. Le relier conserve ses informations et évite un doublon.
              </Text>
            </View>
            <ModalCloseButton accessibilityLabel="Annuler" onPress={onClose} />
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {candidates.map(({contact, reasons}) => {
              const isSelected = selected === contact.id;
              return (
                <TouchableOpacity key={contact.id} accessibilityRole="radio" accessibilityState={{selected: isSelected}}
                  style={[S.row, isSelected && {borderColor: theme.primary, backgroundColor: theme.primary + '10'}]}
                  onPress={() => setSelected(contact.id)}>
                  <MaterialIcons name={isSelected ? 'radio-button-checked' : 'radio-button-unchecked'} size={22}
                    color={isSelected ? theme.primary : Neutral[400]} />
                  <View style={{flex: 1}}>
                    <Text style={S.name}>{contact.firstName} {contact.lastName}</Text>
                    {!!(contact.email || contact.phone) && (
                      <Text style={S.detail}>{[contact.email, contact.phone].filter(Boolean).join(' · ')}</Text>
                    )}
                    <Text style={[S.reason, {color: theme.primary}]}>{reasons.map(reason => LINK_REASON_LABELS[reason]).join(' · ')}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity accessibilityLabel="Relier au contact sélectionné" disabled={!selected}
            style={[S.primary, {backgroundColor: theme.primary}, !selected && {opacity: 0.5}]}
            onPress={() => selected && onChoose(selected)}>
            <Text style={S.primaryText}>Relier à ce contact</Text>
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Créer un nouveau contact" style={S.secondary} onPress={() => onChoose(null)}>
            <Text style={[S.secondaryText, {color: theme.primary}]}>Aucun de ces contacts : en créer un nouveau</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

const S = StyleSheet.create({
  overlay: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent'},
  sheet: {backgroundColor: Neutral[0], borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.base, maxHeight: '85%'},
  header: {flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.md, marginBottom: Spacing.md},
  title: {fontSize: 18, fontWeight: '700', color: Neutral[800]},
  subtitle: {fontSize: 13, color: Neutral[500], marginTop: 4, lineHeight: 18},
  row: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, padding: Spacing.md, borderRadius: Radius.lg, borderWidth: 1.5, borderColor: Neutral[200], marginBottom: Spacing.sm},
  name: {fontSize: 15, fontWeight: '600', color: Neutral[800]},
  detail: {fontSize: 12, color: Neutral[500], marginTop: 1},
  reason: {fontSize: 12, fontWeight: '600', marginTop: 2},
  primary: {height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.sm},
  primaryText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
  secondary: {paddingVertical: Spacing.md, alignItems: 'center', marginBottom: Spacing.sm},
  secondaryText: {fontSize: 14, fontWeight: '600'},
});

export default LinkContactModal;
