import React, {useEffect, useRef, useState} from 'react';
import {View, Text, TextInput, TouchableOpacity, StyleSheet, Platform} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing, Typography} from '../theme/designSystem';
import {BirthInformationDraft, changeBirthYear, changeBirthAge, createBirthDraft, MIN_BIRTH_YEAR} from '../utils/birthInformation';

interface Props {
  value: BirthInformationDraft;
  onChange: (value: BirthInformationDraft) => void;
}

const BirthInformationInput: React.FC<Props> = ({value, onChange}) => {
  const {theme} = useTheme();
  const [showPicker, setShowPicker] = useState(false);
  const partialMode = useRef<'year' | 'age'>(value.mode === 'age' ? 'age' : 'year');
  useEffect(() => {
    if (value.mode !== 'date') partialMode.current = value.mode;
  }, [value.mode]);
  return (
    <View>
      <Text style={s.label}>Naissance</Text>
      <View style={s.modes}>
        {(['date', 'partial'] as const).map(mode => {
          const selected = mode === 'date' ? value.mode === 'date' : value.mode !== 'date';
          return <TouchableOpacity key={mode} accessibilityRole="button" accessibilityState={{selected}}
            style={[s.mode, selected && {backgroundColor: theme.primary}]}
            onPress={() => {
              setShowPicker(false);
              if (selected) return;
              onChange(mode === 'date' ? {...value, mode: 'date'}
                : partialMode.current === 'age' ? changeBirthAge(value, value.age) : changeBirthYear(value, value.year));
            }}>
            <Text style={[s.modeText, selected && {color: '#fff'}]}>
              {mode === 'date' ? 'Date complète' : 'Année / Âge'}
            </Text>
          </TouchableOpacity>;
        })}
      </View>
      {value.mode === 'date' ? <>
        <View style={s.row}>
          <TouchableOpacity style={s.dateButton} onPress={() => setShowPicker(true)}>
            <MaterialIcons name="event" color={theme.primary} size={20} />
            <Text style={s.modeText}>{value.dateOfBirth?.toLocaleDateString('fr-FR') || 'Sélectionner une date'}</Text>
          </TouchableOpacity>
          {value.dateOfBirth && <TouchableOpacity accessibilityLabel="Effacer la date de naissance" onPress={() => onChange(createBirthDraft())}>
            <MaterialIcons name="close" size={22} color={Neutral[600]} />
          </TouchableOpacity>}
        </View>
        {showPicker && <DateTimePicker value={value.dateOfBirth || new Date()} mode="date" display="default"
          minimumDate={new Date(MIN_BIRTH_YEAR, 0, 1)} maximumDate={new Date()}
          onChange={(event, date) => {
            setShowPicker(Platform.OS === 'ios' && event.type !== 'dismissed');
            if (event.type !== 'dismissed' && date) onChange(createBirthDraft({dateOfBirth: date}));
          }} />}
      </> : <>
        <View style={s.row}>
          <View style={s.field}>
            <Text style={s.fieldLabel}>Année{value.mode === 'age' ? ' estimée' : ' de naissance'}</Text>
            <TextInput accessibilityLabel="Année de naissance" style={s.input} keyboardType="number-pad"
              value={value.year} onChangeText={text => onChange(changeBirthYear(value, text))} placeholder="Ex. 1990" maxLength={4} />
          </View>
          <View style={s.field}>
            <Text style={s.fieldLabel}>Âge{value.mode === 'year' ? ' approximatif' : ''}</Text>
            <TextInput accessibilityLabel="Âge" style={s.input} keyboardType="number-pad"
              value={value.age} onChangeText={text => onChange(changeBirthAge(value, text))} placeholder="Ex. 36" maxLength={3} />
          </View>
        </View>
        <Text style={s.hint}>Sans jour ni mois, les valeurs calculées sont approximatives. Aucun rappel d'anniversaire ni ajout au calendrier.</Text>
      </>}
    </View>
  );
};
const s = StyleSheet.create({
  label: {...Typography.label, color: Neutral[700], marginTop: Spacing.base, marginBottom: Spacing.sm},
  modes: {flexDirection: 'row', gap: 6, marginBottom: Spacing.sm},
  mode: {flex: 1, alignItems: 'center', paddingVertical: 10, borderRadius: Radius.md, backgroundColor: Neutral[100]},
  modeText: {...Typography.body, color: Neutral[700]},
  row: {flexDirection: 'row', gap: 12, alignItems: 'center'},
  field: {flex: 1},
  fieldLabel: {...Typography.label, color: Neutral[600], marginBottom: 6},
  input: {...Typography.body, padding: 12, borderRadius: Radius.md, backgroundColor: Neutral[50], borderWidth: 1, borderColor: Neutral[200], color: Neutral[800]},
  dateButton: {flex: 1, flexDirection: 'row', gap: 8, alignItems: 'center', padding: Spacing.base, borderRadius: Radius.md, backgroundColor: Neutral[50], borderWidth: 1, borderColor: Neutral[200]},
  hint: {...Typography.bodySm, color: Neutral[600], marginTop: Spacing.sm},
});
export default BirthInformationInput;
