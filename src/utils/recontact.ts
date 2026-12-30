import {Contact} from '../types';

export interface RecontactSettings {
  // Interrupteur général des rappels « reprendre contact »
  enabled: boolean;
  // Rythme appliqué aux contacts qui n'ont pas de rythme propre
  defaultDays: number;
}

export const DEFAULT_RECONTACT_SETTINGS: RecontactSettings = {enabled: true, defaultDays: 14};

// Rythmes proposés pour un contact : null = rythme par défaut, 0 = aucun rappel pour ce contact
export const CONTACT_FREQUENCY_PRESETS: {label: string; value: number | null}[] = [
  {label: 'Par défaut', value: null},
  {label: '1 semaine', value: 7},
  {label: '2 semaines', value: 14},
  {label: '1 mois', value: 30},
  {label: '3 mois', value: 90},
  {label: '6 mois', value: 180},
  {label: 'Pas de rappel', value: 0},
];

// Rythmes proposés pour le réglage général
export const DEFAULT_FREQUENCY_CHOICES: {label: string; value: number}[] = CONTACT_FREQUENCY_PRESETS
  .filter((preset): preset is {label: string; value: number} => !!preset.value);

export function frequencyLabel(days: number | null | undefined): string {
  const preset = CONTACT_FREQUENCY_PRESETS.find(item => item.value === (days ?? null));
  if (preset) return preset.label;
  return days && days > 0 ? `${days} jours` : 'Par défaut';
}

// Nombre de jours après lequel le contact doit être relancé, ou null si aucun rappel ne doit être affiché
export function reminderThresholdDays(
  contact: Pick<Contact, 'contactFrequencyDays'>,
  settings: RecontactSettings,
): number | null {
  if (!settings.enabled) return null;
  const own = contact.contactFrequencyDays;
  if (own === 0) return null;
  return own && own > 0 ? own : settings.defaultDays;
}
