import {Contact} from '../types';
import {parseBirthDate} from './birthday';

export type BirthInformation = Pick<Contact, 'dateOfBirth' | 'birthYear' | 'birthYearEstimated' | 'age'>;
export interface BirthInformationDraft {
  mode: 'date' | 'year' | 'age';
  dateOfBirth?: Date;
  year: string;
  age: string;
}

export const MIN_BIRTH_YEAR = 1900;
const integer = (text: string): number | null => /^\d+$/.test(text) ? Number(text) : null;

export function getContactAge(info: BirthInformation, today = new Date()): number | null {
  const birth = parseBirthDate(info.dateOfBirth);
  if (birth) {
    let age = today.getFullYear() - birth.getFullYear();
    if (today.getMonth() < birth.getMonth() || (today.getMonth() === birth.getMonth() && today.getDate() < birth.getDate())) age--;
    return age >= 0 ? age : null;
  }
  if (info.birthYear != null) {
    const year = Number(info.birthYear);
    return Number.isInteger(year) && year >= MIN_BIRTH_YEAR && year <= today.getFullYear() ? today.getFullYear() - year : null;
  }
  if (info.age == null) return null;
  const age = Number(info.age);
  return Number.isInteger(age) && age >= 0 ? age : null;
}

export function getContactAgeLabel(info: BirthInformation, today = new Date()): string | null {
  const age = getContactAge(info, today);
  return age === null ? null : `${!parseBirthDate(info.dateOfBirth) && info.birthYear != null ? 'environ ' : ''}${age} ans`;
}

export function createBirthDraft(info: BirthInformation = {}, today = new Date()): BirthInformationDraft {
  const birth = parseBirthDate(info.dateOfBirth);
  const age = getContactAge(info, today);
  const year = birth?.getFullYear() ?? info.birthYear ?? (age !== null ? today.getFullYear() - age : undefined);
  return {
    mode: birth ? 'date' : info.birthYear != null && !info.birthYearEstimated ? 'year' : age !== null ? 'age' : 'date',
    dateOfBirth: birth ?? undefined,
    year: year != null ? String(year) : '',
    age: age !== null ? String(age) : '',
  };
}

export function changeBirthYear(draft: BirthInformationDraft, text: string, today = new Date()): BirthInformationDraft {
  const year = integer(text);
  return {...draft, mode: 'year', year: text, age: year !== null && year >= MIN_BIRTH_YEAR && year <= today.getFullYear() ? String(today.getFullYear() - year) : ''};
}

export function changeBirthAge(draft: BirthInformationDraft, text: string, today = new Date()): BirthInformationDraft {
  const age = integer(text);
  return {...draft, mode: 'age', age: text, year: age !== null && age <= today.getFullYear() - MIN_BIRTH_YEAR ? String(today.getFullYear() - age) : ''};
}

export function resolveBirthInformation(draft: BirthInformationDraft, today = new Date()): BirthInformation {
  if (draft.mode === 'date') {
    if (!draft.dateOfBirth) return {};
    const date = parseBirthDate(draft.dateOfBirth);
    if (!date || date > today) throw new Error('La date de naissance doit être une date valide, non future.');
    return {dateOfBirth: date, age: getContactAge({dateOfBirth: date}, today) ?? undefined};
  }
  const text = draft.mode === 'year' ? draft.year : draft.age;
  if (!text.trim()) return {};
  const value = integer(text);
  if (value === null || (draft.mode === 'year'
    ? value < MIN_BIRTH_YEAR || value > today.getFullYear()
    : value > today.getFullYear() - MIN_BIRTH_YEAR)) {
    throw new Error(draft.mode === 'year'
      ? `Saisissez une année entre ${MIN_BIRTH_YEAR} et ${today.getFullYear()}.`
      : `Saisissez un âge entre 0 et ${today.getFullYear() - MIN_BIRTH_YEAR} ans.`);
  }
  const birthYear = draft.mode === 'year' ? value : today.getFullYear() - value;
  return {birthYear, birthYearEstimated: draft.mode === 'age', age: today.getFullYear() - birthYear};
}

export function serializeBirthDate(value: unknown): string | null {
  const date = parseBirthDate(value);
  if (value != null && value !== '' && !date) throw new Error('Date de naissance invalide.');
  return date ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}` : null;
}
