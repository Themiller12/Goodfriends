import React, {useCallback, useEffect, useState} from 'react';
import {
  Alert,
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Switch,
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
import ContactNotesService from '../services/ContactNotesService';
import {ContactNote, ContactNoteInput, ContactNoteKind, DatePrecision} from '../types';
import {DATE_PRECISIONS, NOTE_KINDS, formatPartialDate, noteKindMeta, parseIsoDate, toIsoDate} from '../utils/partialDate';

interface Props {
  contactId: string;
  // Ancien champ « notes » du contact : repris une seule fois comme première note datée
  legacyText?: string;
  legacyCreatedAt?: string; // ISO
}

const EMPTY: ContactNoteInput = {kind: 'note', content: '', eventDate: null, datePrecision: 'day', remindOn: null};

// Notes datées et faits marquants d'un contact (déménagement, nouveau travail, allergie…), synchronisés avec le serveur.
const ContactNotesSection: React.FC<Props> = ({contactId, legacyText, legacyCreatedAt}) => {
  const {theme} = useTheme();
  const [notes, setNotes] = useState<ContactNote[]>([]);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<{id: string | null; value: ContactNoteInput} | null>(null);
  const [saving, setSaving] = useState(false);
  const [picker, setPicker] = useState<'event' | 'remind' | null>(null);

  const refresh = useCallback(async () => {
    setNotes(await ContactNotesService.getCached(contactId));
    try {
      await ContactNotesService.migrateLegacy(contactId, legacyText, legacyCreatedAt);
      setNotes(await ContactNotesService.load(contactId));
      setLoadError(false);
    } catch (error) {
      console.warn('[ContactNotes] chargement impossible:', error);
      setLoadError(true);
    }
  }, [contactId, legacyText, legacyCreatedAt]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const open = (note?: ContactNote) => setEditing(note
    ? {id: note.id, value: {kind: note.kind, content: note.content, eventDate: note.eventDate, datePrecision: note.datePrecision, remindOn: note.remindOn}}
    : {id: null, value: EMPTY});

  const patch = (change: Partial<ContactNoteInput>) =>
    setEditing(current => (current ? {...current, value: {...current.value, ...change}} : current));

  const save = async () => {
    if (!editing || !editing.value.content.trim()) return;
    setSaving(true);
    try {
      const value = {...editing.value, content: editing.value.content.trim()};
      if (editing.id) await ContactNotesService.update(contactId, editing.id, value);
      else await ContactNotesService.create(contactId, value);
      setNotes(await ContactNotesService.getCached(contactId));
      setEditing(null);
    } catch (error: any) {
      Alert.alert('Erreur', error?.response?.data?.message || error?.message || "Impossible d'enregistrer la note");
    } finally {
      setSaving(false);
    }
  };

  const remove = (note: ContactNote) => {
    Alert.alert('Supprimer la note', 'Cette note sera supprimée définitivement.', [
      {text: 'Annuler', style: 'cancel'},
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          try {
            await ContactNotesService.remove(contactId, note.id);
            setNotes(await ContactNotesService.getCached(contactId));
          } catch (error: any) {
            Alert.alert('Erreur', error?.message || 'Impossible de supprimer la note');
          }
        },
      },
    ]);
  };

  const value = editing?.value;

  return (
    <View style={S.card}>
      <View style={S.header}>
        <Text style={S.title}>Faits marquants & notes</Text>
        <TouchableOpacity accessibilityLabel="Ajouter une note" onPress={() => open()} hitSlop={{top: 8, right: 8, bottom: 8, left: 8}}
          style={[S.addButton, {backgroundColor: theme.primary + '15'}]}>
          <MaterialIcons name="add" size={18} color={theme.primary} />
        </TouchableOpacity>
      </View>

      {loadError && (
        <TouchableOpacity onPress={refresh}>
          <Text style={S.warning}>Synchronisation impossible — touchez pour réessayer</Text>
        </TouchableOpacity>
      )}
      {notes.length === 0 && !loadError && (
        <TouchableOpacity onPress={() => open()} activeOpacity={0.7}>
          <Text style={S.placeholder}>« A déménagé à Lyon », « nouveau travail », « allergique aux noix »… Touchez + pour noter.</Text>
        </TouchableOpacity>
      )}

      {notes.map((note, index) => {
        const meta = noteKindMeta(note.kind);
        return (
          <View key={note.id} style={[S.row, index < notes.length - 1 && S.rowBorder]}>
            <View style={[S.kindIcon, {backgroundColor: meta.color + '18'}]}>
              <MaterialIcons name={meta.icon as any} size={18} color={meta.color} />
            </View>
            <TouchableOpacity style={S.rowBody} onPress={() => open(note)} activeOpacity={0.7}>
              <Text style={S.content}>{note.content}</Text>
              <Text style={S.meta}>
                {meta.label}
                {note.eventDate ? ` · ${formatPartialDate(note.eventDate, note.datePrecision)}` : ''}
              </Text>
              {!!note.remindOn && (
                <View style={S.reminder}>
                  <MaterialIcons name="notifications-active" size={13} color={theme.primary} />
                  <Text style={[S.reminderText, {color: theme.primary}]}>Rappel le {formatPartialDate(note.remindOn)}</Text>
                </View>
              )}
            </TouchableOpacity>
            <TouchableOpacity accessibilityLabel="Supprimer la note" onPress={() => remove(note)} hitSlop={{top: 8, right: 8, bottom: 8, left: 8}}>
              <MaterialIcons name="delete-outline" size={20} color="#cc4444" />
            </TouchableOpacity>
          </View>
        );
      })}

      <Modal visible={!!editing} transparent animationType="slide" onRequestClose={() => !saving && setEditing(null)}>
        <View style={S.overlay}>
          <View style={S.sheet}>
            <View style={S.sheetHeader}>
              <Text style={S.sheetTitle}>{editing?.id ? 'Modifier la note' : 'Nouvelle note'}</Text>
              <ModalCloseButton onPress={() => !saving && setEditing(null)} />
            </View>
            {value && (
              <ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
                <View style={S.chips}>
                  {NOTE_KINDS.map(kind => {
                    const selected = value.kind === kind.key;
                    return (
                      <TouchableOpacity key={kind.key} accessibilityRole="button" accessibilityState={{selected}}
                        style={[S.chip, selected && {backgroundColor: kind.color, borderColor: kind.color}]}
                        onPress={() => patch({kind: kind.key as ContactNoteKind})}>
                        <MaterialIcons name={kind.icon as any} size={15} color={selected ? '#FFF' : kind.color} />
                        <Text style={[S.chipText, selected && {color: '#FFF'}]}>{kind.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>

                <TextInput
                  accessibilityLabel="Texte de la note"
                  style={S.input}
                  value={value.content}
                  onChangeText={content => patch({content})}
                  multiline
                  maxLength={2000}
                  placeholder="Ex. : a déménagé à Lyon"
                  placeholderTextColor={Neutral[400]}
                  textAlignVertical="top"
                />

                <Text style={S.label}>Date du fait (facultatif)</Text>
                <View style={S.chips}>
                  {DATE_PRECISIONS.map(option => {
                    const selected = value.datePrecision === option.key;
                    return (
                      <TouchableOpacity key={option.key} accessibilityRole="button" accessibilityState={{selected}}
                        style={[S.chip, selected && {backgroundColor: theme.primary, borderColor: theme.primary}]}
                        onPress={() => patch({datePrecision: option.key as DatePrecision})}>
                        <Text style={[S.chipText, selected && {color: '#FFF'}]}>{option.label}</Text>
                      </TouchableOpacity>
                    );
                  })}
                </View>
                <View style={S.dateRow}>
                  <TouchableOpacity accessibilityLabel="Choisir la date du fait" style={S.dateButton} onPress={() => setPicker('event')}>
                    <MaterialIcons name="event" size={18} color={theme.primary} />
                    <Text style={S.dateText}>{value.eventDate ? formatPartialDate(value.eventDate, value.datePrecision) : 'Choisir une date'}</Text>
                  </TouchableOpacity>
                  {!!value.eventDate && (
                    <TouchableOpacity accessibilityLabel="Effacer la date" onPress={() => patch({eventDate: null})}>
                      <MaterialIcons name="close" size={20} color={Neutral[500]} />
                    </TouchableOpacity>
                  )}
                </View>

                <View style={S.switchRow}>
                  <View style={{flex: 1}}>
                    <Text style={S.label}>Me le rappeler</Text>
                    <Text style={S.hint}>Un rappel sur l'accueil à la date choisie</Text>
                  </View>
                  <Switch
                    value={!!value.remindOn}
                    onValueChange={on => {
                      if (!on) patch({remindOn: null});
                      else {
                        patch({remindOn: toIsoDate(new Date())});
                        setPicker('remind');
                      }
                    }}
                    trackColor={{false: Neutral[200], true: theme.primary + '88'}}
                    thumbColor={value.remindOn ? theme.primary : Neutral[0]}
                  />
                </View>
                {!!value.remindOn && (
                  <TouchableOpacity accessibilityLabel="Choisir la date du rappel" style={S.dateButton} onPress={() => setPicker('remind')}>
                    <MaterialIcons name="notifications-active" size={18} color={theme.primary} />
                    <Text style={S.dateText}>{formatPartialDate(value.remindOn)}</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  accessibilityLabel="Enregistrer la note"
                  style={[S.save, {backgroundColor: theme.primary}, (!value.content.trim() || saving) && {opacity: 0.5}]}
                  disabled={!value.content.trim() || saving}
                  onPress={save}>
                  {saving ? <ActivityIndicator color="#FFF" /> : <Text style={S.saveText}>Enregistrer</Text>}
                </TouchableOpacity>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {picker && value && (
        <DateTimePicker
          mode="date"
          display="default"
          value={parseIsoDate(picker === 'event' ? value.eventDate : value.remindOn) ?? new Date()}
          onChange={(event, date) => {
            const target = picker;
            setPicker(null);
            if (event.type === 'dismissed' || !date) return;
            patch(target === 'event' ? {eventDate: toIsoDate(date)} : {remindOn: toIsoDate(date)});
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
  row: {flexDirection: 'row', alignItems: 'flex-start', paddingVertical: Spacing.md, gap: Spacing.md},
  rowBorder: {borderBottomWidth: 1, borderBottomColor: '#f0ede4'},
  kindIcon: {width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center'},
  rowBody: {flex: 1},
  content: {fontSize: 15, color: Neutral[800], lineHeight: 21},
  meta: {fontSize: 12, color: Neutral[500], marginTop: 2},
  reminder: {flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4},
  reminderText: {fontSize: 12, fontWeight: '600'},
  overlay: {flex: 1, justifyContent: 'flex-end', backgroundColor: 'transparent'},
  sheet: {backgroundColor: Neutral[0], borderTopLeftRadius: Radius.xl, borderTopRightRadius: Radius.xl, padding: Spacing.base, maxHeight: '88%'},
  sheetHeader: {flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: Spacing.md},
  sheetTitle: {fontSize: 18, fontWeight: '700', color: Neutral[800]},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: Spacing.md},
  chip: {flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 7, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Neutral[200]},
  chipText: {fontSize: 13, fontWeight: '600', color: Neutral[700]},
  input: {minHeight: 90, borderWidth: 1, borderColor: Neutral[200], borderRadius: Radius.lg, padding: Spacing.md, fontSize: 15, color: Neutral[800], marginBottom: Spacing.md},
  label: {fontSize: 14, fontWeight: '600', color: Neutral[800], marginBottom: 6},
  hint: {fontSize: 12, color: Neutral[500]},
  dateRow: {flexDirection: 'row', alignItems: 'center', gap: Spacing.md, marginBottom: Spacing.md},
  dateButton: {flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10, paddingHorizontal: 14, borderRadius: Radius.lg, borderWidth: 1, borderColor: Neutral[200], alignSelf: 'flex-start', marginBottom: Spacing.md},
  dateText: {fontSize: 14, color: Neutral[800]},
  switchRow: {flexDirection: 'row', alignItems: 'center', marginBottom: Spacing.sm},
  save: {height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.sm, marginBottom: Spacing.base},
  saveText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
});

export default ContactNotesSection;
