import React, {useCallback, useEffect, useRef, useState} from 'react';
import {ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing} from '../theme/designSystem';
import ContactLinkService, {LinkProposal, LinkProposalField} from '../services/ContactLinkService';
import {formatPartialDate} from '../utils/partialDate';

interface Props {
  // Change pour redemander les propositions (ouverture de l'écran, demande d'ami acceptée…)
  checkSignal?: number;
  // Appelé quand une fiche a été complétée (rechargement des contacts)
  onApplied?: () => void;
}

const FIELD_LABELS: Record<LinkProposalField, string> = {
  email: 'Adresse e-mail',
  phone: 'Téléphone',
  dateOfBirth: 'Date de naissance',
  photo: 'Photo de profil',
};

// Propose de compléter, champ par champ, un contact relié à un compte GoodFriends avec les informations de son profil.
// Les informations déjà saisies ne sont jamais remplacées.
const LinkProposalsHost: React.FC<Props> = ({checkSignal = 0, onApplied}) => {
  const {theme} = useTheme();
  const [queue, setQueue] = useState<LinkProposal[]>([]);
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  // Propositions repoussées (croix) : redemandées seulement à la prochaine ouverture de l'application
  const postponed = useRef(new Set<string>());
  const current = queue[0];
  const lastCurrent = useRef(current);
  if (current) lastCurrent.current = current;
  const shown = current ?? lastCurrent.current;

  const refresh = useCallback(async () => {
    try {
      const proposals = (await ContactLinkService.list()).filter(p => !postponed.current.has(p.contactId));
      setQueue(proposals);
    } catch {
      // Hors ligne : la proposition reste côté serveur
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh, checkSignal]);

  useEffect(() => {
    if (!current) return;
    setChecked(Object.fromEntries(current.fields.map(item => [item.field, true])));
  }, [current]);

  const next = () => setQueue(items => items.slice(1));

  const apply = async () => {
    if (!current) return;
    const fields = current.fields.map(item => item.field).filter(field => checked[field]);
    setBusy(true);
    try {
      if (fields.length > 0) {
        await ContactLinkService.apply(current.contactId, fields);
        onApplied?.();
      } else {
        await ContactLinkService.dismiss(current.contactId);
      }
      next();
    } catch (error: any) {
      Alert.alert('Erreur', error?.message || 'Impossible de compléter le contact');
    } finally {
      setBusy(false);
    }
  };

  const dismiss = async () => {
    if (!current) return;
    setBusy(true);
    try {
      await ContactLinkService.dismiss(current.contactId);
      next();
    } catch (error: any) {
      Alert.alert('Erreur', error?.message || 'Impossible d\'ignorer la proposition');
    } finally {
      setBusy(false);
    }
  };

  const postpone = () => {
    if (current) postponed.current.add(current.contactId);
    next();
  };

  const valueLabel = (field: LinkProposalField, value: string | null) =>
    field === 'dateOfBirth' ? formatPartialDate(value) : field === 'photo' ? 'Utiliser sa photo GoodFriends' : value ?? '';

  return (
    <Modal visible={!!current} transparent animationType="slide" onRequestClose={postpone}>
      <View style={S.overlay}>
        <View style={S.sheet}>
          <View style={S.header}>
            <View style={{flex: 1}}>
              <Text style={S.title}>Compléter {shown?.firstName} {shown?.lastName} ?</Text>
              <Text style={S.subtitle}>
                Ce contact est maintenant relié à son compte GoodFriends. Ces informations de son profil manquent dans votre fiche
                (vos informations ne sont jamais remplacées) :
              </Text>
            </View>
            <ModalCloseButton accessibilityLabel="Plus tard" onPress={postpone} />
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {shown?.fields.map(item => {
              const isChecked = !!checked[item.field];
              return (
                <TouchableOpacity key={item.field} accessibilityRole="checkbox" accessibilityState={{checked: isChecked}}
                  style={S.row} onPress={() => setChecked(state => ({...state, [item.field]: !state[item.field]}))}>
                  <MaterialIcons name={isChecked ? 'check-box' : 'check-box-outline-blank'} size={24}
                    color={isChecked ? theme.primary : Neutral[400]} />
                  <View style={{flex: 1}}>
                    <Text style={S.label}>{FIELD_LABELS[item.field]}</Text>
                    <Text style={S.value}>{valueLabel(item.field, item.value)}</Text>
                  </View>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          <TouchableOpacity accessibilityLabel="Compléter la fiche" disabled={busy}
            style={[S.primary, {backgroundColor: theme.primary}, busy && {opacity: 0.6}]} onPress={apply}>
            {busy ? <ActivityIndicator color="#FFF" /> : <Text style={S.primaryText}>Compléter la fiche</Text>}
          </TouchableOpacity>
          <TouchableOpacity accessibilityLabel="Ne pas compléter" disabled={busy} style={S.secondary} onPress={dismiss}>
            <Text style={[S.secondaryText, {color: theme.primary}]}>Garder ma fiche telle quelle</Text>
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
  row: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Neutral[100]},
  label: {fontSize: 13, color: Neutral[500]},
  value: {fontSize: 15, color: Neutral[800], fontWeight: '500', marginTop: 1},
  primary: {height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.sm},
  primaryText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
  secondary: {paddingVertical: Spacing.md, alignItems: 'center', marginBottom: Spacing.sm},
  secondaryText: {fontSize: 14, fontWeight: '600'},
});

export default LinkProposalsHost;
