import {Child, Contact} from '../types';
import {parseBirthDate} from './birthday';

// Enfant copié vers un autre contact quand il est « en commun » avec un conjoint
export interface CommonChildAssignment {
  targetContactId: string;
  child: Child;
}

export interface CommonChildCandidate {
  child: Child;
  // 'self' : enfant du contact modifié, à proposer au conjoint ; 'spouse' : enfant du conjoint, à proposer au contact
  owner: 'self' | 'spouse';
  targetContactId: string;
}

// Identifiant du contact en cours de saisie quand il n'est pas encore enregistré
export const SELF_CONTACT = 'self';

const normalizeName = (name?: string) =>
  (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();

const birthKey = (child: Child): string | null => {
  const date = parseBirthDate(child.dateOfBirth);
  if (date) return `${date.getFullYear()}-${date.getMonth() + 1}-${date.getDate()}`;
  return child.birthYear != null ? String(child.birthYear) : null;
};

// Même prénom, et même naissance quand elle est connue des deux côtés (une année seule se compare à l'année de la date)
export function isSameChild(a: Child, b: Child): boolean {
  if (normalizeName(a.firstName) !== normalizeName(b.firstName)) return false;
  const first = birthKey(a);
  const second = birthKey(b);
  if (!first || !second) return true;
  return first === second || first.split('-')[0] === second.split('-')[0];
}

/**
 * Enfants à proposer quand un conjoint est ajouté : ceux du contact absents chez le conjoint, et ceux du conjoint
 * absents chez le contact. Un enfant déjà présent des deux côtés (même prénom et même naissance) n'est pas reproposé.
 */
export function findCommonChildCandidates(
  ownChildren: Child[],
  ownContactId: string | undefined,
  spouse: Pick<Contact, 'id' | 'children'>,
): CommonChildCandidate[] {
  const spouseChildren = spouse.children ?? [];
  return [
    ...ownChildren
      .filter(child => !spouseChildren.some(other => isSameChild(child, other)))
      .map(child => ({child, owner: 'self' as const, targetContactId: spouse.id})),
    ...spouseChildren
      .filter(child => !ownChildren.some(other => isSameChild(child, other)))
      .map(child => ({child, owner: 'spouse' as const, targetContactId: ownContactId ?? SELF_CONTACT})),
  ];
}

const newChildId = () => `child_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

// Copie de l'enfant pour l'autre parent (nouvel identifiant : un enfant appartient à un seul contact)
export const copyChild = (child: Child): Child => ({...child, id: newChildId(), gifts: child.gifts ? [...child.gifts] : undefined});

// Ajoute les enfants absents sans jamais créer de doublon
export function mergeChildren(existing: Child[], additions: Child[]): Child[] {
  const merged = [...existing];
  for (const child of additions) {
    if (!merged.some(other => isSameChild(child, other))) merged.push(child);
  }
  return merged;
}

/**
 * Applique les enfants communs aux contacts concernés (hors contact en cours de saisie, géré par le formulaire).
 * `contacts` doit être la liste à jour après l'enregistrement du contact modifié.
 */
export async function applyCommonChildren(
  assignments: CommonChildAssignment[],
  contacts: Contact[],
  save: (contact: Contact) => Promise<void>,
): Promise<void> {
  const targets = [...new Set(assignments.map(assignment => assignment.targetContactId))];
  for (const targetId of targets) {
    const target = contacts.find(contact => contact.id === targetId);
    if (!target) continue;
    const additions = assignments.filter(a => a.targetContactId === targetId).map(a => a.child);
    const children = mergeChildren(target.children ?? [], additions);
    if (children.length !== (target.children ?? []).length) {
      await save({...target, children, updatedAt: new Date()});
    }
  }
}
