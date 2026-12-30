import {Contact} from '../types';

export interface LinkPerson {
  firstName?: string;
  lastName?: string;
  email?: string;
  phone?: string;
}

export type LinkReason = 'email' | 'phone' | 'name';

export interface LinkCandidate {
  contact: Contact;
  reasons: LinkReason[];
}

const PLACEHOLDER_NAMES = ['prenom', 'non renseigne'];

const normalize = (text?: string | null) =>
  (text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const digits = (phone?: string | null) => (phone ?? '').replace(/\D+/g, '');

// +33 6 12 34 56 78 et 06 12 34 56 78 : mêmes 9 derniers chiffres
export const phonesMatch = (a?: string | null, b?: string | null): boolean => {
  const first = digits(a);
  const second = digits(b);
  return first.length >= 9 && second.length >= 9 && first.slice(-9) === second.slice(-9);
};

// L'API masque l'adresse (j***@d***.fr) quand son propriétaire ne l'a pas rendue cherchable : jamais comparable
const comparableEmail = (email?: string | null) => (email && !email.includes('*') ? email.trim().toLowerCase() : '');

const sameName = (contact: Contact, person: LinkPerson): boolean => {
  const first = normalize(person.firstName);
  const last = normalize(person.lastName);
  if (!first || !last || PLACEHOLDER_NAMES.includes(first) || PLACEHOLDER_NAMES.includes(last)) return false;
  const contactFirst = normalize(contact.firstName);
  const contactLast = normalize(contact.lastName);
  // Le prénom et le nom peuvent avoir été saisis dans l'ordre inverse
  return (contactFirst === first && contactLast === last) || (contactFirst === last && contactLast === first);
};

/**
 * Contacts déjà créés qui peuvent correspondre à un utilisateur GoodFriends : même e-mail, même téléphone ou même nom.
 * Les contacts déjà reliés à un compte sont exclus. Les correspondances d'e-mail / de téléphone viennent en premier.
 */
export function findLinkCandidates(contacts: Contact[], person: LinkPerson): LinkCandidate[] {
  const email = comparableEmail(person.email);
  const candidates: LinkCandidate[] = [];
  for (const contact of contacts) {
    if (contact.goodfriendsUserId) continue;
    const reasons: LinkReason[] = [];
    if (email && comparableEmail(contact.email) === email) reasons.push('email');
    if (phonesMatch(contact.phone, person.phone)) reasons.push('phone');
    if (sameName(contact, person)) reasons.push('name');
    if (reasons.length) candidates.push({contact, reasons});
  }
  const strength = (candidate: LinkCandidate) => (candidate.reasons.includes('name') && candidate.reasons.length === 1 ? 1 : 0);
  return candidates.sort((a, b) => strength(a) - strength(b));
}

export const LINK_REASON_LABELS: Record<LinkReason, string> = {
  email: 'Même adresse e-mail',
  phone: 'Même numéro de téléphone',
  name: 'Même nom',
};
