import {Contact} from '../types';

// Dernier contact enregistré depuis l'écran de modification : la fiche affichée en dessous
// l'applique immédiatement au retour, sans attendre le rechargement réseau (pas de données périmées).
let pending: Contact | null = null;

export const publishSavedContact = (contact: Contact): void => {
  pending = contact;
};

export const takeSavedContact = (contactId: string): Contact | null => {
  const contact = pending;
  pending = null;
  return contact && String(contact.id) === String(contactId) ? contact : null;
};
