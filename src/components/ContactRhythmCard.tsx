import React from 'react';
import {StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing} from '../theme/designSystem';
import {CONTACT_FREQUENCY_PRESETS, RecontactSettings} from '../utils/recontact';

interface Props {
  value: number | null | undefined;
  settings: RecontactSettings;
  disabled?: boolean;
  onChange: (days: number | null) => void;
}

// Rythme de contact souhaité pour un contact : « famille proche : toutes les 2 semaines », ou aucun rappel.
const ContactRhythmCard: React.FC<Props> = ({value, settings, disabled, onChange}) => {
  const {theme} = useTheme();
  const current = value ?? null;
  const hint = !settings.enabled
    ? 'Les rappels sont désactivés dans Paramètres → Notifications.'
    : current === 0
      ? 'Ce contact ne sera jamais proposé en rappel.'
      : current === null
        ? `Rythme par défaut : tous les ${settings.defaultDays} jours.`
        : `Rappel après ${current} jour${current > 1 ? 's' : ''} sans contact.`;

  return (
    <View style={S.card}>
      <View style={S.header}>
        <MaterialIcons name="update" size={20} color={theme.primary} />
        <Text style={S.title}>Rythme de contact</Text>
      </View>
      <View style={S.chips}>
        {CONTACT_FREQUENCY_PRESETS.map(preset => {
          const selected = current === preset.value;
          return (
            <TouchableOpacity key={String(preset.value)} accessibilityRole="button" accessibilityState={{selected, disabled}}
              disabled={disabled}
              style={[S.chip, selected && {backgroundColor: theme.primary, borderColor: theme.primary}, disabled && {opacity: 0.5}]}
              onPress={() => onChange(preset.value)}>
              <Text style={[S.chipText, selected && {color: '#FFF'}]}>{preset.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>
      <Text style={S.hint}>{hint}</Text>
    </View>
  );
};

const S = StyleSheet.create({
  card: {backgroundColor: '#fff', borderRadius: 16, padding: Spacing.base, marginHorizontal: Spacing.base, marginTop: Spacing.base},
  header: {flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: Spacing.sm},
  title: {fontSize: 16, fontWeight: '700', color: Neutral[800]},
  chips: {flexDirection: 'row', flexWrap: 'wrap', gap: 8},
  chip: {paddingVertical: 7, paddingHorizontal: 12, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Neutral[200]},
  chipText: {fontSize: 13, fontWeight: '600', color: Neutral[700]},
  hint: {fontSize: 12, color: Neutral[500], marginTop: Spacing.sm},
});

export default ContactRhythmCard;
