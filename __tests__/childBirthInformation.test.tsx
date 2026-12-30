import React from 'react';
import {Alert, Text, TextInput, TouchableOpacity, View} from 'react-native';
import {act, create, ReactTestInstance, ReactTestRenderer} from 'react-test-renderer';
import RelationsEditor, {RelationsValue} from '../src/components/RelationsEditor';
import BirthInformationInput from '../src/components/BirthInformationInput';

jest.mock('@react-native-community/datetimepicker', () => 'DateTimePicker');
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: '#673ab7'}})}));

let tree: ReactTestRenderer;
let value: RelationsValue;
let onChange: jest.Mock;
const card = (id: string) => tree.root.findAllByType(View).find(node => node.props.testID === `child-card-${id}`)!;
const button = (root: ReactTestInstance, text: string) => root.findAllByType(TouchableOpacity)
  .find(node => node.findAllByType(Text).some(label => label.props.children === text))!;
const update = () => tree.update(<RelationsEditor value={value} onChange={onChange} allContacts={[]} />);
const startEdit = async () => {
  await act(async () => tree.root.findAllByType(TouchableOpacity).find(node => node.props.accessibilityLabel === 'Modifier Anna')!.props.onPress());
};
const partial = async () => {
  await act(async () => card('anna').findByType(BirthInformationInput).findAllByType(TouchableOpacity)
    .filter(node => node.props.accessibilityRole === 'button')[1].props.onPress());
};

beforeEach(async () => {
  value = {children: [
    {id: 'anna', firstName: 'Anna', dateOfBirth: new Date(2018, 5, 15), notes: 'Note', gifts: ['Livre']},
    {id: 'leo', firstName: 'Léo', birthYear: 2020},
  ], familyMembers: [], relationships: []};
  onChange = jest.fn((next: RelationsValue) => {value = next;});
  await act(async () => {tree = create(<RelationsEditor value={value} onChange={onChange} allContacts={[]} />);});
});
afterEach(async () => {await act(async () => tree.unmount()); jest.restoreAllMocks();});

it('édite dans la carte de l’enfant et conserve les informations partielles après enregistrement ou annulation', async () => {
  await startEdit();
  expect(card('anna').findAllByType(BirthInformationInput)).toHaveLength(1);
  expect(tree.root.findAllByType(BirthInformationInput)).toHaveLength(1);
  expect(card('leo').findAllByType(TextInput)).toHaveLength(0);
  await partial();
  await act(async () => card('anna').findByProps({accessibilityLabel: 'Âge'}).props.onChangeText('7'));
  expect(card('anna').findByProps({accessibilityLabel: 'Année de naissance'}).props.value).toBe(String(new Date().getFullYear() - 7));
  expect(onChange).not.toHaveBeenCalled();
  await act(async () => button(card('anna'), 'Modifier').props.onPress());
  expect(value.children[0]).toEqual(expect.objectContaining({
    id: 'anna', birthYear: new Date().getFullYear() - 7, birthYearEstimated: true, age: 7, notes: 'Note', gifts: ['Livre'],
  }));
  expect(value.children[0].dateOfBirth).toBeUndefined();
  expect(value.children[1]).toEqual({id: 'leo', firstName: 'Léo', birthYear: 2020});
  await act(async () => update());
  await startEdit();
  expect(card('anna').findByProps({accessibilityLabel: 'Âge'}).props.value).toBe('7');
  await act(async () => card('anna').findByProps({accessibilityLabel: 'Âge'}).props.onChangeText('9'));
  await act(async () => button(card('anna'), 'Annuler').props.onPress());
  expect(card('anna').findAllByType(TextInput)).toHaveLength(0);
  expect(onChange).toHaveBeenCalledTimes(1);
  expect(value.children[0].age).toBe(7);
});

it('remplace une année seule par une date complète sans conserver de naissance partielle', async () => {
  value.children[0] = {id: 'anna', firstName: 'Anna', birthYear: 2018};
  await act(async () => update());
  await startEdit();
  await act(async () => button(card('anna'), 'Date complète').props.onPress());
  await act(async () => button(card('anna'), 'Sélectionner une date').props.onPress());
  const date = new Date(2018, 5, 15);
  await act(async () => tree.root.findByType('DateTimePicker' as React.ElementType).props.onChange({type: 'set'}, date));
  await act(async () => button(card('anna'), 'Modifier').props.onPress());
  expect(value.children[0].dateOfBirth).toEqual(date);
  expect(value.children[0].birthYear).toBeUndefined();
  expect(value.children[0].birthYearEstimated).toBeUndefined();
});

it('permet d’ajouter un enfant avec un âge de zéro sans inventer de date', async () => {
  value.children = [];
  await act(async () => update());
  await act(async () => button(tree.root, 'Ajouter').props.onPress());
  await act(async () => tree.root.findByProps({placeholder: 'Prénom'}).props.onChangeText('Bébé'));
  await act(async () => button(tree.root, 'Année / Âge').props.onPress());
  await act(async () => tree.root.findByProps({accessibilityLabel: 'Âge'}).props.onChangeText('0'));
  await act(async () => button(tree.root, 'Ajouter').props.onPress());
  expect(value.children[0]).toEqual(expect.objectContaining({
    firstName: 'Bébé', birthYear: new Date().getFullYear(), birthYearEstimated: true, age: 0,
  }));
  expect(value.children[0].dateOfBirth).toBeUndefined();
});

it('signale une année invalide sans fermer la carte ni modifier l’enfant', async () => {
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
  await startEdit();
  await partial();
  await act(async () => card('anna').findByProps({accessibilityLabel: 'Année de naissance'}).props.onChangeText('3000'));
  await act(async () => button(card('anna'), 'Modifier').props.onPress());
  expect(alert).toHaveBeenCalledWith('Erreur', expect.stringContaining('Saisissez une année'));
  expect(onChange).not.toHaveBeenCalled();
  expect(card('anna').findAllByType(BirthInformationInput)).toHaveLength(1);
});
