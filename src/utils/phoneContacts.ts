import {Contact as PhoneContact} from 'react-native-contacts';
import {createBirthDraft, MIN_BIRTH_YEAR} from './birthInformation';

export interface IndexedPhoneContact {
  contact: PhoneContact;
  name: string;
  detail: string;
  searchText: string;
  phoneDigits: string;
}

const normalize = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('fr').trim();

// Un seul collateur réutilisé : localeCompare(…, 'fr', options) en recrée un à chaque comparaison, très lent sur des milliers de contacts.
let collator: Intl.Collator | null = null;
const compareNames = (a: string, b: string) => {
  if (!collator) collator = new Intl.Collator('fr', {sensitivity: 'base'});
  return collator.compare(a, b);
};

// Seuls les champs utiles à l'import sont conservés (adresses, notes, URL… alourdiraient inutilement la mémoire).
const toLiteContact = (contact: PhoneContact): PhoneContact => ({
  recordID: contact.recordID,
  givenName: contact.givenName,
  familyName: contact.familyName,
  emailAddresses: contact.emailAddresses.slice(0, 1),
  phoneNumbers: contact.phoneNumbers.slice(0, 1),
  birthday: contact.birthday,
} as PhoneContact);

export function indexPhoneContacts(contacts: PhoneContact[]): IndexedPhoneContact[] {
  return contacts.map(contact => {
    const names = [contact.givenName, contact.middleName, contact.familyName].filter(Boolean).join(' ');
    const name = contact.displayName || names || contact.company || contact.phoneNumbers[0]?.number || contact.emailAddresses[0]?.email || 'Contact sans nom';
    return {
      contact: toLiteContact(contact), name,
      detail: contact.phoneNumbers[0]?.number || contact.emailAddresses[0]?.email || contact.company || '',
      searchText: normalize([name, names, contact.company, ...contact.phoneNumbers.map(p => p.number), ...contact.emailAddresses.map(e => e.email)].join(' ')),
      phoneDigits: contact.phoneNumbers.map(p => p.number.replace(/\D/g, '')).join(' '),
    };
  }).sort((a, b) => compareNames(a.name, b.name));
}

// Répertoire indexé gardé en mémoire (jamais écrit sur disque) : la modale d'import s'ouvre instantanément
// et la lecture native, longue sur un gros répertoire, se fait en arrière-plan.
let cache: {index: IndexedPhoneContact[]; loadedAt: number} | null = null;
let inFlight: Promise<IndexedPhoneContact[]> | null = null;
let cacheGeneration = 0;

export const getCachedPhoneIndex = () => cache?.index ?? null;

export const isPhoneIndexFresh = (maxAgeMs: number) => !!cache && Date.now() - cache.loadedAt < maxAgeMs;

export const clearPhoneContactsCache = () => {
  cache = null;
  inFlight = null;
  cacheGeneration++;
};

export function loadPhoneContactIndex(readAll: () => Promise<PhoneContact[]>): Promise<IndexedPhoneContact[]> {
  if (inFlight) return inFlight;
  const generation = ++cacheGeneration;
  const request = (async () => {
    const start = Date.now();
    const contacts = await readAll();
    const read = Date.now();
    const index = indexPhoneContacts(contacts);
    console.log(`[PhoneContacts] ${contacts.length} contacts : lecture ${read - start} ms, indexation ${Date.now() - read} ms`);
    if (generation === cacheGeneration) cache = {index, loadedAt: Date.now()};
    return index;
  })();
  inFlight = request;
  const release = () => {
    if (inFlight === request) inFlight = null;
  };
  request.then(release, release);
  return request;
}

export function searchPhoneContacts(index: IndexedPhoneContact[], query: string): IndexedPhoneContact[] {
  const normalized = normalize(query);
  if (!normalized) return index;
  if (/^[+\d\s().-]+$/.test(normalized) && /\d/.test(normalized)) {
    const digits = normalized.replace(/\D/g, '');
    return index.filter(item => item.phoneDigits.includes(digits));
  }
  const terms = normalized.split(/\s+/);
  return index.filter(item => terms.every(term => item.searchText.includes(term)));
}

export function phoneContactBirthDraft(contact: PhoneContact, today = new Date()) {
  const birthday = contact.birthday;
  if (!birthday?.year || birthday.year < MIN_BIRTH_YEAR || birthday.year > today.getFullYear()) return createBirthDraft();
  const date = new Date(birthday.year, birthday.month - 1, birthday.day);
  if (date.getFullYear() === birthday.year && date.getMonth() === birthday.month - 1 && date.getDate() === birthday.day && date <= today) {
    return createBirthDraft({dateOfBirth: date}, today);
  }
  return createBirthDraft({birthYear: birthday.year}, today);
}
