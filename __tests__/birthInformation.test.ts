import {Contact as PhoneContact} from 'react-native-contacts';
import {changeBirthAge, changeBirthYear, createBirthDraft, getContactAge, getContactAgeLabel, resolveBirthInformation, serializeBirthDate} from '../src/utils/birthInformation';
import {parseBirthDate, getDaysUntilBirthday} from '../src/utils/birthday';
import {indexPhoneContacts, phoneContactBirthDraft, searchPhoneContacts} from '../src/utils/phoneContacts';

const today = new Date(2026, 10, 29);
const phoneContact = (patch: Partial<PhoneContact> = {}): PhoneContact => ({
  recordID: '1', backTitle: '', company: null, emailAddresses: [], displayName: null,
  familyName: '', givenName: '', middleName: '', jobTitle: null, phoneNumbers: [],
  hasThumbnail: false, thumbnailPath: '', isStarred: false, postalAddresses: [],
  prefix: null, suffix: null, department: null, imAddresses: [], urlAddresses: [], note: null,
  ...patch,
});

describe('naissance complète ou partielle', () => {
  it('calcule le bon âge avant et le jour de la naissance anniversaire', () => {
    const dateOfBirth = new Date(1990, 10, 30);
    expect(getContactAge({dateOfBirth}, today)).toBe(35);
    expect(getContactAge({dateOfBirth}, new Date(2026, 10, 30))).toBe(36);
  });

  it('enregistre une année sans fabriquer le 1er janvier et recalcule l’âge au changement d’année', () => {
    const draft = changeBirthYear(createBirthDraft(), '1990', today);
    expect(draft.age).toBe('36');
    const birth = resolveBirthInformation(draft, today);
    expect(birth).toEqual({birthYear: 1990, birthYearEstimated: false, age: 36});
    expect(getDaysUntilBirthday(birth.dateOfBirth)).toBeNull();
    expect(getContactAgeLabel(birth, new Date(2027, 0, 1))).toBe('environ 37 ans');
  });

  it('déduit une année estimée depuis l’âge, y compris zéro', () => {
    const draft = changeBirthAge(createBirthDraft(), '0', today);
    expect(draft.year).toBe('2026');
    expect(resolveBirthInformation(draft, today)).toEqual({birthYear: 2026, birthYearEstimated: true, age: 0});
    expect(createBirthDraft(resolveBirthInformation(draft, today), today).mode).toBe('age');
  });

  it('ignore la date complète conservée dans le brouillon quand on choisit seulement l’année', () => {
    const draft = changeBirthYear(createBirthDraft({dateOfBirth: new Date(1990, 11, 31)}, today), '1990', today);
    expect(resolveBirthInformation(draft, today).dateOfBirth).toBeUndefined();
    expect(resolveBirthInformation({...draft, mode: 'date'}, today).birthYear).toBeUndefined();
  });

  it.each(['1899', '2027', '-5', '1990.5', 'abc'])('refuse une année invalide : %s', year => {
    expect(() => resolveBirthInformation(changeBirthYear(createBirthDraft(), year, today), today)).toThrow();
  });

  it.each(['-1', '127', '1.5'])('refuse un âge invalide : %s', age => {
    expect(() => resolveBirthInformation(changeBirthAge(createBirthDraft(), age, today), today)).toThrow();
  });

  it('efface les informations en vidant le champ, sans remplacer une entrée invalide par une date', () => {
    expect(resolveBirthInformation(changeBirthYear(createBirthDraft(), '', today), today)).toEqual({});
    expect(parseBirthDate('1990')).toBeNull();
    expect(parseBirthDate('2026-02-30')).toBeNull();
    expect(() => serializeBirthDate('2026-02-30')).toThrow('Date de naissance invalide');
  });

  it('conserve le jour civil local lors de la sérialisation et accepte le 29 février', () => {
    const date = new Date(2000, 1, 29, 0, 15);
    expect(serializeBirthDate(date)).toBe('2000-02-29');
    expect(parseBirthDate('2000-02-29')?.getDate()).toBe(29);
    expect(parseBirthDate('2000-02-29')?.getMonth()).toBe(1);
  });
});

describe('répertoire du téléphone', () => {
  const emilie = phoneContact({
    givenName: 'Émilie', familyName: 'Dupont',
    phoneNumbers: [{label: 'mobile', number: '+33 (6) 12-34-56-78'}],
    emailAddresses: [{label: 'travail', email: 'Emilie@example.test'}],
  });

  it('recherche sans accents, dans plusieurs mots et dans les emails ou numéros formatés', () => {
    const index = indexPhoneContacts([emilie]);
    expect(searchPhoneContacts(index, 'dupont emilie')).toHaveLength(1);
    expect(searchPhoneContacts(index, 'EMILIE@EXAMPLE')).toHaveLength(1);
    expect(searchPhoneContacts(index, '+33 6 12 34')).toHaveLength(1);
    expect(searchPhoneContacts(index, 'inconnu')).toHaveLength(0);
  });

  it('retrouve un contact au milieu d’un grand répertoire', () => {
    const contacts = Array.from({length: 5000}, (_, i) => phoneContact({recordID: String(i), givenName: `Contact ${i}`}));
    contacts[2471] = {...emilie, recordID: '2471'};
    expect(searchPhoneContacts(indexPhoneContacts(contacts), 'emilie').map(item => item.contact.recordID)).toEqual(['2471']);
  });

  it('ne transforme pas un anniversaire sans année en date de naissance fictive', () => {
    const draft = phoneContactBirthDraft(phoneContact({birthday: {day: 15, month: 3}}), today);
    expect(resolveBirthInformation(draft, today)).toEqual({});
  });

  it('importe une année seule comme information partielle', () => {
    const draft = phoneContactBirthDraft(phoneContact({birthday: {day: 0, month: 0, year: 1990}}), today);
    expect(resolveBirthInformation(draft, today)).toEqual({birthYear: 1990, birthYearEstimated: false, age: 36});
  });
});
