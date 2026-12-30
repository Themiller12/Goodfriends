import React from 'react';
import {TextInput, TouchableOpacity} from 'react-native';
import {act, create} from 'react-test-renderer';
import BirthInformationInput from '../src/components/BirthInformationInput';
import {BirthInformationDraft, createBirthDraft, resolveBirthInformation} from '../src/utils/birthInformation';

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7'}})}));

it('met à jour immédiatement l’année ou l’âge, puis exclut la date complète à l’enregistrement', async () => {
  let value: BirthInformationDraft = createBirthDraft({dateOfBirth: new Date(1990, 11, 31)});
  const onChange = jest.fn((next: BirthInformationDraft) => {value = next;});
  let tree!: ReturnType<typeof create>;
  await act(async () => {tree = create(<BirthInformationInput value={value} onChange={onChange} />);});
  expect(tree.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityRole === 'button')).toHaveLength(2);
  await act(async () => tree.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityRole === 'button')[1].props.onPress());
  await act(async () => tree.update(<BirthInformationInput value={value} onChange={onChange} />));
  expect(tree.root.findByProps({accessibilityLabel: 'Âge'}).props.value).toBe(String(new Date().getFullYear() - 1990));
  await act(async () => tree.root.findAllByType(TextInput)[1].props.onChangeText('25'));
  await act(async () => tree.update(<BirthInformationInput value={value} onChange={onChange} />));
  expect(tree.root.findByProps({accessibilityLabel: 'Année de naissance'}).props.value).toBe(String(new Date().getFullYear() - 25));
  expect(resolveBirthInformation(value).dateOfBirth).toBeUndefined();
  expect(resolveBirthInformation(value).birthYearEstimated).toBe(true);
  for (const index of [0, 1]) {
    await act(async () => tree.root.findAllByType(TouchableOpacity).filter(node => node.props.accessibilityRole === 'button')[index].props.onPress());
    await act(async () => tree.update(<BirthInformationInput value={value} onChange={onChange} />));
  }
  expect(resolveBirthInformation(value).birthYearEstimated).toBe(true);
  await act(async () => tree.unmount());
});
