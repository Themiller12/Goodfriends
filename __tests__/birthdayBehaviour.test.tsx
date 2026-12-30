import React from 'react';
import {Animated, FlatList, StyleSheet, TouchableOpacity} from 'react-native';
import {act, create} from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PushNotification from 'react-native-push-notification';
import BirthdaysScreen from '../src/screens/BirthdaysScreen';
import NotificationService from '../src/services/NotificationService';
import StorageService from '../src/services/StorageService';
import {Contact} from '../src/types';

let mockPrimary = '#673ab7';
jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'));
jest.mock('react-native-push-notification', () => ({
  configure: jest.fn(), createChannel: jest.fn(), localNotificationSchedule: jest.fn(),
  Importance: {HIGH: 4},
}));
jest.mock('../src/services/StorageService', () => ({getContacts: jest.fn()}));
jest.mock('../src/services/E2EEService', () => ({}));
jest.mock('../src/services/ApiClient', () => ({}));
jest.mock('../src/components/AppModal', () => 'Modal');
jest.mock('../src/components/ScreenHeader', () => 'ScreenHeader');
jest.mock('../src/components/LoadingView', () => 'LoadingView');
jest.mock('react-native-vector-icons/MaterialIcons', () => 'MaterialIcons');
jest.mock('../src/context/ThemeContext', () => ({useTheme: () => ({theme: {primary: mockPrimary, background: '#fff'}})}));

const contact = (patch: Partial<Contact> = {}): Contact => ({
  id: 'contact', firstName: 'Test', lastName: 'Contact', relationships: [],
  children: [], professionsStudies: [], groupIds: [], createdAt: new Date(), updatedAt: new Date(), ...patch,
});

beforeEach(async () => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  mockPrimary = '#673ab7';
  await AsyncStorage.setItem('@notification_settings', JSON.stringify({birthdayNotificationsEnabled: true, messageNotificationsEnabled: true}));
  jest.spyOn(Animated, 'parallel').mockReturnValue({start: jest.fn(), stop: jest.fn(), reset: jest.fn()});
});
afterEach(() => {jest.restoreAllMocks(); jest.useRealTimers();});

it('exclut les naissances partielles de la page et suit la couleur du thème pour le calendrier', async () => {
  const exact = contact({id: 'exact', dateOfBirth: new Date(1990, 5, 15)});
  jest.mocked(StorageService.getContacts).mockResolvedValue([
    exact, contact({id: 'year', birthYear: 1985}), contact({id: 'age', age: 25}),
  ]);
  const navigation = {goBack: jest.fn(), addListener: jest.fn().mockReturnValue(jest.fn())};
  let tree!: ReturnType<typeof create>;
  await act(async () => {tree = create(<BirthdaysScreen navigation={navigation} />);});
  expect(tree.root.findByType(FlatList).props.data.map((item: {id: string}) => item.id)).toEqual(['exact']);
  const calendar = () => tree.root.findAllByType(TouchableOpacity).find(node => node.findAllByProps({name: 'event'}).length > 0)!;
  expect(StyleSheet.flatten(calendar().props.style).backgroundColor).toBe('#673ab7');
  expect(calendar().findByProps({name: 'event'}).props.color).toBe('#FFF');
  mockPrimary = '#e91e63';
  await act(async () => tree.update(<BirthdaysScreen navigation={navigation} />));
  expect(StyleSheet.flatten(calendar().props.style).backgroundColor).toBe('#e91e63');
  await act(async () => tree.unmount());
});

it('ne planifie aucun rappel pour une année ou un âge seuls, mais conserve la veille et le jour pour une date complète', async () => {
  await NotificationService.scheduleBirthdayNotificationsForContact(contact({birthYear: 1990}));
  await NotificationService.scheduleBirthdayNotificationsForContact(contact({age: 36}));
  expect(PushNotification.localNotificationSchedule).not.toHaveBeenCalled();
  await NotificationService.scheduleBirthdayNotificationsForContact(contact({dateOfBirth: new Date(1990, 5, 15)}));
  expect(PushNotification.localNotificationSchedule).toHaveBeenCalledTimes(2);
  const calls = jest.mocked(PushNotification.localNotificationSchedule).mock.calls;
  expect(calls.map(([notification]) => notification.repeatType)).toEqual(['year', 'year']);
});

it('ne planifie des rappels que pour les enfants avec une date complète, indépendamment de la naissance du parent', async () => {
  await NotificationService.scheduleBirthdayNotificationsForContact(contact({children: [
    {id: 'year', firstName: 'Année', birthYear: 2018},
    {id: 'age', firstName: 'Âge', birthYear: new Date().getFullYear(), birthYearEstimated: true, age: 0},
  ]}));
  expect(PushNotification.localNotificationSchedule).not.toHaveBeenCalled();
  await NotificationService.scheduleBirthdayNotificationsForContact(contact({birthYear: 1990, children: [
    {id: 'date', firstName: 'Date', dateOfBirth: new Date(2018, 5, 15)},
  ]}));
  expect(PushNotification.localNotificationSchedule).toHaveBeenCalledTimes(2);
});
