import React, {useCallback, useEffect, useState} from 'react';
import {
  Alert,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import Modal from './AppModal';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing} from '../theme/designSystem';
import ContactGiftsService from '../services/ContactGiftsService';
import {ContactGift, ContactGiftInput} from '../types';
import {formatPartialDate, parseIsoDate, toIsoDate} from '../utils/partialDate';

interface Props {
  contactId: string;
}

const OCCASIONS = ['Anniversaire', 'Noël', 'Mariage', 'Naissance', 'Remerciement'];
const EMPTY: ContactGiftInput = {title: '', status: 'idea', budget: null, occasion: null, offeredOn: null, notes: null};

const formatBudget = (budget: number) => `${budget.toLocaleString('fr-FR', {maximumFractionDigits: 2})} €`;

// « Noël 2025 » : occasion + année de l'offre
export const describeOffer = (gift: Pick<ContactGift, 'occasion' | 'offeredOn'>): string => {
  const year = parseIsoDate(gift.offeredOn)?.getFullYear();
  return [gift.occasion, year].filter(Boolean).join(' ');
};

// Idées cadeaux et cadeaux déjà offerts à un contact (adultes comme enfants).
const ContactGiftsSection: React.FC<Props> = ({contactId}) => {
  const {theme} = useTheme();
  const [gifts, setGifts] = useState<ContactGift[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<{id: string | null; value: ContactGiftInput; budgetText: string} | null>(null);
  const [saving, setSaving] = useState(false);
  const [showPicker, setShowPicker] = useState(false);

  const refresh = useCallback(async () => {
    setGifts(await ContactGiftsService.getCached(contactId));
    try {
      setGifts(await ContactGiftsService.load(contactId));
      setLoadError(false);
    } catch (error) {
      console.warn('[ContactGifts] chargement impossible:', error);
      setLoadError(true);
    }
  }, [contactId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const open = (gift?: ContactGift) => setEditing(gift
    ? {id: gift.id, budgetText: gift.budget != null ? String(gift.budget) : '',
      value: {title: gift.title, status: gift.status, budget: gift.budget, occasion: gift.occasion, offeredOn: gift.offeredOn, notes: gift.notes}}
    : {id: null, value: EMPTY, budgetText: ''});

  const patch = (change: Partial<ContactGiftInput>) =>
    setEditing(current => (current ? {...current, value: {...current.value, ...change}} : current));

  const save = async () => {
    if (!editing || !editing.value.title.trim()) return;
    const budget = editing.budgetText.trim() === '' ? null : Number(editing.budgetText.replace(',', '.'));
    if (budget !== null && (!Number.isFinite(budget) || budget < 0)) {
      Alert.alert('Budget invalide', 'Saisissez un montant positif, par exemple 25 ou 19,90.');
      return;
    }
    setSaving(true);
    try {
      const value: ContactGiftInput = {
        ...editing.value,
        title: editing.value.title.trim(),
        budget,
        occasion: editing.value.occasion?.trim() || null,
        notes: editing.value.notes?.trim() || null,
        offeredOn: editing.value.status === 'offered' ? editing.value.offeredOn : null,
      };
      if (editing.id) await ContactGiftsService.update(contactId, editing.id, value);
      else await ContactGiftsService.create(contactId, value);
      setGifts(await ContactGiftsService.getCached(contactId));
      setEditing(null);
    } catch (error: any) {
      Alert.alert('Erreur', error?.response?.data?.message || error?.message || "Impossible d'enregistrer le cadeau");
    } finally {
      setSaving(false);
    }
  };

  const markOffered = async (gift: ContactGift) => {
    try {
      await ContactGiftsService.update(contactId, gift.id, {
        title: gift.title, budget: gift.budget, occasion: gift.occasion, notes: gift.notes,
        status: 'offered', offeredOn: toIsoDate(new Date()),
      });
      setGifts(await ContactGiftsService.getCached(contactId));
    } catch (error: any) {
      Alert.alert('Erreur', error?.message || 'Impossible de modifier le cadeau');
    }
  };

  const remove = (gift: ContactGift) => {
    Alert.alert('Supprimer ce cadeau', gift.title, [
      {text: 'Annuler', style: 'cancel'},
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await ContactGiftsService.remove(contactId, gift.id);
            setGifts(await ContactGiftsService.getCached(contactId));
          } catch (error: any) {
            Alert.alert('Erreur', error?.message || 'Impossible de supprimer le cadeau');
          }
        },
      },
    ]);
  };

  const value = editing?.value;
  const ideas = gifts.filter(gift => gift.status === 'idea');
  const offered = gifts.filter(gift => gift.status === 'offered');

  const renderGift = (gift: ContactGift) => (
    <View key={gift.id} style={S.row}>
      <TouchableOpacity style={S.rowBody} onPress={() => open(gift)} activeOpacity={0.7}>
        <Text style={S.giftTitle}>{gift.title}</Text>
        <Text style={S.meta}>
          {gift.status === 'offered' ? `Offert${describeOffer(gift) ? ` · ${describeOffer(gift)}` : ''}` : 'Idée'}
          {gift.budget != null ? ` · ${formatBudget(gift.budget)}` : ''}
        </Text>
        {!!gift.notes && <Text style={S.notes}>{gift.notes}</Text>}
      </TouchableOpacity>
      {gift.status === 'idea' && (
        <TouchableOpacity accessibilityLabel={`Marquer « ${gift.title} » comme offert`} onPress={() => markOffered(gift)}
          style={[S.offerButton, {borderColor: theme.primary}]}>
          <MaterialIcons name="check" size={16} color={theme.primary} />
          <Text style={[S.offerText, {color: theme.primary}]}>Offert</Text>
        </TouchableOpacity>
      )}
      <TouchableOpacity accessibilityLabel="Supprimer le cadeau" onPress={() => remove(gift)} hitSlop={{top: 8, right: 8, bottom: 8, left: 8}}>
        <MaterialIcons name="delete-outline" size={20} color="#cc4444" />
      </TouchableOpacity>
    </View>
  );

  return (
    <View style={S.card}>
      <View style={S.header}>
        <Text style={S.title}>Idées cadeaux</Text>
        <TouchableOpacity accessibilityLabel="Ajouter un cadeau" onPress={() => open()} hitSlop={{top: 8, right: 8, bottom: 8, left: 8}}
          style={[S.addButton, {backgroundColor: theme.primary + '15'}]}>
          <MaterialIcons name="add" size={18} color={theme.primary} />
        </TouchableOpacity>
      </View>

      {loadError && (
        <TouchableOpacity onPress={refresh}>
          <Text style={S.warning}>Synchronisation impossible — touchez pour réessayer</Text>
        </TouchableOpacity>
      )}
      {gifts.length === 0 && !loadError && (
        <TouchableOpacity onPress={() => open()} activeOpacity={0.7}>
          <Text style={S.placeholder}>Notez vos idées et les cadeaux déjà offerts (« livre de cuisine, Noël 2025 »).</Text>
        </TouchableOpacity>
      )}
      {ideas.map(renderGift)}
      {offered.length > 0 && ideas.length > 0 && <View style={S.separator} />}
      {offered.map(renderGift)}

      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => !saving && setEditing(null)}>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>{editing?.id ? 'Modifier le cadeau' : 'Nouveau cadeau'}</Text>
              <ModalCloseButton onPress={() => !saving && setEditing(null)} />
            </View>
            {value && editing && (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <TextInput accessibilityLabel="Nom du cadeau" style={S.input} value={value.title}
                  onChangeText={title => patch({title})} maxLength={200}
                  placeholder="Ex. : livre de cuisine" placeholderTextColor={Neutral[400]} />

                <View style={S.chips}>
                  {([['idea', 'Idée'], ['offered', 'Déjà offert']] as const).map(([status, label]) => {
                    const selected = value.status === status;
                    return (
                      <TouchableOpacity key={status} accessibilityRole="button" accessibilityState={{selected}}
                        style={[S.chip, selected && {backgroundColor: theme.primary, borderColor: theme.primary}]}
                        onPress={() => patch({status, offeredOn: status === 'offered' ? value.offeredOn ?? toIsoDate(new Date()) : null})}>
                        <Text style={[S.chipText, selected && {color: '#FFF'}]}>{label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <Text style={S.label}>Budget (facultatif)</Text>
                <TextInput accessibilityLabel="Budget" style={S.input} value={editing.budgetText}
                  onChangeText={budgetText => setEditing(current => (current ? {...current, budgetText} : current))}
                  keyboardType="decimal-pad" placeholder="25" placeholderTextColor={Neutral[400]} />

                <Text style={S.label}>Occasion (facultatif)</Text>
                <View style={S.chips}>
                  {OCCASIONS.map(occasion => {
                    const selected = value.occasion === occasion;
                    return (
                      <TouchableOpacity key={occasion} accessibilityRole="button" accessibilityState={{selected}}
                        style={[S.chip, selected && {backgroundColor: theme.primary, borderColor: theme.primary}]}
                        onPress={() => patch({occasion: selected ? null : occasion})}>
                        <Text style={[S.chipText, selected && {color: '#FFF'}]}>{occasion}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <TextInput accessibilityLabel="Autre occasion" style={S.input} value={value.occasion ?? ''}
                  onChangeText={occasion => patch({occasion})} maxLength={100}
                  placeholder="Autre occasion" placeholderTextColor={Neutral[400]} />

                {value.status === 'offered' && (
                  <>
                    <Text style={S.label}>Offert le</Text>
                    <TouchableOpacity accessibilityLabel="Choisir la date d'offre" style={S.dateButton} onPress={() => setShowPicker(true)}>
                      <MaterialIcons name="event" size={18} color={theme.primary} />
                      <Text style={S.dateText}>{value.offeredOn ? formatPartialDate(value.offeredOn) : 'Choisir une date'}</Text>
                    </TouchableOpacity>
                  </>
                )}

                <TextInput accessibilityLabel="Notes sur le cadeau" style={[S.input, {minHeight: 70}]} value={value.notes ?? ''}
                  onChangeText={notes => patch({notes})} multiline maxLength={1000} textAlignVertical="top"
                  placeholder="Notes (taille, magasin, lien…)" placeholderTextColor={Neutral[400]} />

                <TouchableOpacity accessibilityLabel="Enregistrer le cadeau"
                  style={[S.save, {backgroundColor: theme.primary}, (!value.title.trim() || saving) && {opacity: 0.5}]}
                  disabled={!value.title.trim() || saving} onPress={save}>
                  {saving ? <ActivityIndicator color="#FFF" /> : <Text style={S.saveText}>Enregistrer</Text>}
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {showPicker && value && (
        <DateTimePicker
          mode="date"
          display="default"
          maximumDate={new Date()}
          value={parseIsoDate(value.offeredOn) ?? new Date()}
          onChange={(event, date) => {
            setShowPicker(false);
            if (event.type !== 'dismissed' && date) patch({offeredOn: toIsoDate(date)});
          }}
        />
      )}
    </View>
  );
};

const S = StyleSheet.create({
  card: {backgroundColor: '#fff', borderRadius: 16, padding: Spacing.base, marginHorizontal: Spacing.base, marginTop: Spacing.base},
  header: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.sm},
  title: {fontSize: 16, fontWeight: '700', color: Neutral[800]},
  addButton: {width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center'},
  placeholder: {fontSize: 13, color: Neutral[500], lineHeight: 19},
  warning: {fontSize: 12, color: '#B26A00', marginBottom: Spacing.sm},
  row: {flexDirection: 'row', alignItems: 'center', paddingVertical: Spacing.sm, gap: Spacing.md},
  rowBody: {flex: 1},
  giftTitle: {fontSize: 15, color: Neutral[800], fontWeight: '500'},
  meta: {fontSize: 12, color: Neutral[500], marginTop: 2},
  notes: {fontSize: 12, color: Neutral[600], marginTop: 2},
  separator: {height: 1, backgroundColor: '#f0ede4', marginVertical: Spacing.sm},
  offerButton: {flexDirection: 'row', alignItems: 'center', gap: 3, paddingVertical: 5, paddingHorizontal: 10, borderRadius: Radius.full, borderWidth: 1.5},
  offerText: {fontSize: 12, fontWeight: '700'},
  overlay: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent'},
  sheet: {backgroundColor: Neutral[0], borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.base, maxHeight: '90%'},
  sheetHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md},
  sheetTitle: {fontSize: 18, fontWeight: '700', color: Neutral[800]},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.md},
  chip: {paddingVertical: 7, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Neutral[200]},
  chipText: {fontSize: 13, fontWeight: '600', color: Neutral[700]},
  input: {borderWidth: 1, borderColor: Neutral[200], borderRadius: Radius.lg, padding: Spacing.md, fontSize: 15, color: Neutral[800], marginBottom: Spacing.md},
  label: {fontSize: 14, fontWeight: '600', color: Neutral[800], marginBottom: 6},
  dateButton: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: Neutral[200], alignSelf: 'flex-start', marginBottom: Spacing.md},
  dateText: {fontSize: 14, color: Neutral[800]},
  save: {height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginBottom: Spacing.base},
  saveText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
});

export default ContactGiftsSection;
