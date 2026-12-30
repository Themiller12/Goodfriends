// Types de relations familiales
export enum RelationType {
  SPOUSE = 'spouse',
  CHILD = 'child',
  PARENT = 'parent',    // conservé pour compatibilité ascendante
  FATHER = 'father',
  MOTHER = 'mother',
  SIBLING = 'sibling',
  COUSIN = 'cousin',
  STEPMOTHER = 'stepmother',
  STEPFATHER = 'stepfather',
  GRANDPARENT = 'grandparent', // déduit automatiquement (parent d'un parent)
  GRANDCHILD = 'grandchild',   // déduit automatiquement (enfant d'un enfant)
  FRIEND = 'friend',
  COLLEAGUE = 'colleague',
  OTHER = 'other',
}

// Type de groupe de contacts
export enum GroupType {
  FAMILY = 'family',
  FRIENDS = 'friends',
  WORK = 'work',
  OTHER = 'other',
}

// Relation entre deux contacts
export interface Relationship {
  id: string;
  contactId: string;
  relationType: RelationType;
  notes?: string;
  customRelationLabel?: string;  // Label libre (affiché à la place du type quand renseigné)
}

// Membre de la famille sans compte Goodfriends (frère, sœur, parent...)
export interface FamilyMemberInfo {
  id: string;
  firstName: string;
  lastName?: string;
  dateOfBirth?: string; // ISO string
  gender?: 'male' | 'female' | 'other';
  relationType: RelationType; // Relation vis-à-vis du contact (ex: SIBLING)
  notes?: string;
}

// Enfant (sans être un contact complet)
export interface Child {
  id: string;
  firstName: string;
  dateOfBirth?: Date;
  birthYear?: number;
  birthYearEstimated?: boolean;
  age?: number;
  gender?: 'male' | 'female' | 'other';
  notes?: string;
  gifts?: string[]; // Liste des cadeaux offerts
}

// Profession ou étude
export interface ProfessionStudy {
  id: string;
  title: string; // Nom de la profession ou de l'étude
  year?: number; // Année de début ou obtention
  notes?: string;
}

// Note libre sur un contact (une par entrée, stocké localement)
export interface NoteEntry {
  id: string;
  text: string;
  createdAt: string; // ISO date string
  updatedAt: string; // ISO date string
}

// Type d'une note datée
export type ContactNoteKind = 'note' | 'move' | 'job' | 'family' | 'health' | 'other';
export type DatePrecision = 'day' | 'month' | 'year';

// Note datée / fait marquant sur un contact (synchronisée avec le serveur)
export interface ContactNote {
  id: string;
  contactId: string;
  kind: ContactNoteKind;
  content: string;
  eventDate: string | null; // AAAA-MM-JJ (premier jour de la période si la précision est le mois ou l'année)
  datePrecision: DatePrecision;
  remindOn: string | null; // AAAA-MM-JJ
  createdAt: string;
  updatedAt: string;
}

export type ContactNoteInput = Pick<ContactNote, 'kind' | 'content' | 'eventDate' | 'datePrecision' | 'remindOn'>;

// Idée cadeau ou cadeau déjà offert à un contact
export interface ContactGift {
  id: string;
  contactId: string;
  title: string;
  status: 'idea' | 'offered';
  budget: number | null;
  occasion: string | null;
  offeredOn: string | null; // AAAA-MM-JJ
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ContactGiftInput = Pick<ContactGift, 'title' | 'status' | 'budget' | 'occasion' | 'offeredOn' | 'notes'>;

// Contact
export interface Contact {
  id: string;
  firstName: string;
  lastName: string;
  email?: string;
  phone?: string;
  dateOfBirth?: Date;
  birthYear?: number;
  birthYearEstimated?: boolean;
  age?: number;
  photo?: string;
  gender?: 'male' | 'female' | 'other';
  allergies?: string;
  travels?: string[];
  profession?: string;
  notes?: string;
  relationships: Relationship[];
  children: Child[];
  professionsStudies: ProfessionStudy[];
  groupIds: string[];
  goodfriendsUserId?: string;
  familyMembers?: FamilyMemberInfo[]; // membres famille sans compte Goodfriends
  createdAt: Date;
  updatedAt: Date;
  lastContactedAt?: Date; // Date du dernier vrai contact (appel, message GF, action manuelle)
  // Rythme de contact souhaité : absent = rythme par défaut de l'application, 0 = aucun rappel, sinon nombre de jours
  contactFrequencyDays?: number | null;
}

// Groupe de contacts
export interface ContactGroup {
  id: string;
  name: string;
  type: GroupType;
  color?: string;
  description?: string;
  contactIds: string[];
  createdAt: Date;
  updatedAt: Date;
}

// Profil utilisateur
export interface UserProfile {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  dateOfBirth?: Date;
  bio?: string;
  photo?: string;
  birthdayNotificationsEnabled?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

// Données de compte utilisateur
export interface UserAccount {
  id: string;
  email: string;
  password: string; // Hash du mot de passe
  profile: UserProfile;
  createdAt: Date;
  lastLogin?: Date;
  isVerified: boolean;
  verificationCode?: string;
}

// Position pour la visualisation graphique
export interface NodePosition {
  x: number;
  y: number;
}

// Nœud du graphe (contact avec position)
export interface GraphNode extends Contact {
  position?: NodePosition;
}

// Lien du graphe (connexion entre contacts)
export interface GraphLink {
  source: string; // Contact ID
  target: string; // Contact ID
  relationType: RelationType;
}

// Réaction sur un message de groupe
export interface GroupMessageReaction {
  userId: string;
  emoji: string; // clé de réaction : 'love'|'like'|'dislike'|'wow'|'angry'
}

// Message local dans un groupe de conversation
export interface GroupMessage {
  id: string;
  senderId: string; // 'me' ou goodfriendsUserId d'un membre
  senderName: string;
  text: string;
  imageBase64?: string; // image en base64
  imageMime?: string;   // ex: 'image/jpeg'
  attachmentType?: 'voice' | 'file' | null;
  attachmentName?: string | null;
  attachmentSize?: number | null;
  attachmentDurationMs?: number | null;
  attachmentUrl?: string | null;
  pending?: boolean; // en attente d'envoi (hors ligne)
  isEncrypted?: boolean; // chiffré de bout en bout (déchiffré à la réception)
  replyToId?: string;
  replyToText?: string;
  replyToSenderName?: string;
  reactions?: GroupMessageReaction[];
  encryptedPayload?: { ciphertext: string; nonce: string; ephemeralPublicKey: string } | null; // à déchiffrer avant affichage
  createdAt: string; // ISO date string
}

// Membre d'un groupe de conversation
export interface GroupMember {
  userId: string; // goodfriendsUserId (peut être vide si contact local seulement)
  contactId: string; // id du Contact local
  firstName: string;
  lastName: string;
  photo?: string;
}

// Groupe de conversation (stocké localement)
export interface GroupChat {
  id: string;
  createdBy?: string;
  name: string;
  members: GroupMember[];
  messages: GroupMessage[];
  messagesLoaded?: boolean; // vrai si les messages viennent d'une réponse du serveur (et non du cache)
  createdAt: string; // ISO date string
  updatedAt: string; // ISO date string
}
