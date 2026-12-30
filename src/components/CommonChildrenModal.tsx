import React, {useEffect, useState} from 'react';
import {ScrollView, StyleSheet, Text, TouchableOpacity, View} from 'react-native';
import Modal from './AppModal';
import ModalCloseButton from './ModalCloseButton';
import {useTheme} from '../context/ThemeContext';
import {Neutral, Radius, Spacing} from '../theme/designSystem';
import {CommonChildCandidate} from '../utils/commonChildren';
import {getContactAgeLabel} from '../utils/birthInformation';

interface Props {
  visible: boolean;
  // Nom du contact modifié et de son conjoint
  ownerName: string;
  spouseName: string;
  candidates: CommonChildCandidate[];
  // Reçoit uniquement les enfants indiqués comme communs aux deux conjoints
  onSubmit: (selected: CommonChildCandidate[]) => void;
  onClose: () => void;
}

// Pour chaque enfant d'un des deux conjoints : est-il aussi l'enfant de l'autre ?
const CommonChildrenModal: React.FC<Props> = ({visible, ownerName, spouseName, candidates, onSubmit, onClose}) => {
  const {theme} = useTheme();
  const [answers, setAnswers] = useState<(boolean | undefined)[]>([]);

  useEffect(() => {
    if (visible) setAnswers(candidates.map(() => undefined));
  }, [visible, candidates]);

  const answered = answers.length === candidates.length && answers.every(answer => answer !== undefined);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={S.overlay}>
        <View style={S.sheet}>
          <View style={S.header}>
            <View style={{flex: 1}}>
              <Text style={S.title}>Enfants en commun ?</Text>
              <Text style={S.subtitle}>
                {ownerName} et {spouseName} sont conjoints. Indiquez pour chaque enfant s'il est aussi celui de l'autre.
              </Text>
            </View>
            <ModalCloseButton accessibilityLabel="Plus tard" onPress={onClose} />
          </View>
          <ScrollView showsVerticalScrollIndicator={false}>
            {candidates.map((candidate, index) => {
              const parent = candidate.owner === 'self' ? ownerName : spouseName;
              const other = candidate.owner === 'self' ? spouseName : ownerName;
              const age = getContactAgeLabel(candidate.child);
              return (
                <View key={`${candidate.child.id}-${index}`} style={S.row}>
                  <Text style={S.childName}>{candidate.child.firstName}{age ? ` (${age})` : ''}</Text>
                  <Text style={S.question}>Enfant de {parent} — aussi l'enfant de {other} ?</Text>
                  <View style={S.choices}>
                    {([[true, 'Oui, en commun'], [false, 'Non']] as const).map(([value, label]) => {
                      const selected = answers[index] === value;
                      return (
                        <TouchableOpacity key={label} accessibilityRole="button" accessibilityState={{selected}}
                          accessibilityLabel={`${candidate.child.firstName} : ${label}`}
                          style={[S.choice, selected && {backgroundColor: theme.primary, borderColor: theme.primary}]}
                          onPress={() => setAnswers(current => current.map((answer, i) => (i === index ? value : answer)))}>
                          <Text style={[S.choiceText, selected && {color: '#FFF'}]}>{label}</Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </ScrollView>
          <TouchableOpacity accessibilityLabel="Valider les enfants en commun" disabled={!answered}
            style={[S.submit, {backgroundColor: theme.primary}, !answered && {opacity: 0.5}]}
            onPress={() => onSubmit(candidates.filter((_, index) => answers[index] === true))}>
            <Text style={S.submitText}>Valider</Text>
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
  row: {paddingVertical: Spacing.md, borderTopWidth: 1, borderTopColor: Neutral[100]},
  childName: {fontSize: 16, fontWeight: '600', color: Neutral[800]},
  question: {fontSize: 13, color: Neutral[500], marginTop: 2, marginBottom: Spacing.sm},
  choices: {flexDirection: 'row', gap: 8},
  choice: {paddingVertical: 8, paddingHorizontal: 16, borderRadius: Radius.full, borderWidth: 1.5, borderColor: Neutral[200]},
  choiceText: {fontSize: 14, fontWeight: '600', color: Neutral[700]},
  submit: {height: 50, borderRadius: Radius.lg, alignItems: 'center', justifyContent: 'center', marginTop: Spacing.md, marginBottom: Spacing.base},
  submitText: {color: '#FFF', fontSize: 16, fontWeight: '700'},
});

export default CommonChildrenModal;
