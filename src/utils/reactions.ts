export const REACTIONS = [
  { key: 'love',    emoji: '❤️' },
  { key: 'like',    emoji: '👍' },
  { key: 'wow',     emoji: '😮' },
  { key: 'haha',    emoji: '😂' },
  { key: 'dislike', emoji: '👎' },
  { key: 'angry',   emoji: '😡' },
];

export const REACTION_EMOJI: Record<string, string> = Object.fromEntries(REACTIONS.map(r => [r.key, r.emoji]));

// Réaction envoyée par un double toucher tant qu'aucune autre n'a été choisie pour la conversation
export const DEFAULT_QUICK_REACTION = 'like';

// Choix proposés pour la réaction rapide : `value` est ce qui est envoyé au serveur
// (clé pour les réactions du sélecteur, emoji tel quel pour les autres).
export const QUICK_REACTION_CHOICES: {value: string; emoji: string}[] = [
  ...REACTIONS.map(r => ({value: r.key, emoji: r.emoji})),
  ...['🔥', '🎉', '😍', '🙏', '👏', '😢', '🤔', '💯', '✅', '😘'].map(emoji => ({value: emoji, emoji})),
];
