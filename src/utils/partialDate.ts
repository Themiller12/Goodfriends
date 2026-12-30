import {ContactNoteKind, DatePrecision} from '../types';

export const NOTE_KINDS: {key: ContactNoteKind; label: string; icon: string; color: string}[] = [
  {key: 'note', label: 'Note', icon: 'sticky-note-2', color: '#6D4C41'},
  {key: 'move', label: 'Déménagement', icon: 'home', color: '#1565C0'},
  {key: 'job', label: 'Travail / études', icon: 'work', color: '#2E7D32'},
  {key: 'family', label: 'Famille', icon: 'favorite', color: '#C2185B'},
  {key: 'health', label: 'Santé', icon: 'healing', color: '#C62828'},
  {key: 'other', label: 'Autre', icon: 'event', color: '#6A1B9A'},
];

export const noteKindMeta = (kind: ContactNoteKind) => NOTE_KINDS.find(item => item.key === kind) ?? NOTE_KINDS[0];

export const DATE_PRECISIONS: {key: DatePrecision; label: string}[] = [
  {key: 'day', label: 'Jour'},
  {key: 'month', label: 'Mois'},
  {key: 'year', label: 'Année'},
];

// 'AAAA-MM-JJ' lu dans le fuseau local (new Date('AAAA-MM-JJ') serait lu en UTC et pourrait reculer d'un jour)
export function parseIsoDate(value: string | null | undefined): Date | null {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})/.exec(value) : null;
  if (!match) return null;
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return isNaN(date.getTime()) ? null : date;
}

export function toIsoDate(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

// « 17 mars 2026 », « mars 2026 » ou « 2026 » selon la précision
export function formatPartialDate(value: string | null | undefined, precision: DatePrecision = 'day'): string {
  const date = parseIsoDate(value);
  if (!date) return '';
  if (precision === 'year') return String(date.getFullYear());
  if (precision === 'month') return date.toLocaleDateString('fr-FR', {month: 'long', year: 'numeric'});
  return date.toLocaleDateString('fr-FR', {day: 'numeric', month: 'long', year: 'numeric'});
}
