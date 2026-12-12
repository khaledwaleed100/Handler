import { BadgeKey, EarnedBadge } from './models';

/** The six parts of the crest, in the order they're drawn (same as the server's badgeService). */
export const CREST_SECTIONS: { id: string; icon: string; keys: BadgeKey[] }[] = [
  { id: 'attacking', icon: 'ball', keys: ['goals', 'braces', 'hatTrick', 'topScorer'] },
  { id: 'winning', icon: 'trophy', keys: ['wins', 'winRun', 'unbeaten'] },
  { id: 'defending', icon: 'shield', keys: ['cleanSheet', 'keeperMatches'] },
  { id: 'commitment', icon: 'calendar', keys: ['matches', 'streak', 'fullMonth', 'onTime'] },
  { id: 'spirit', icon: 'users', keys: ['duo', 'kudos', 'quick', 'paid'] },
  { id: 'form', icon: 'star', keys: ['potm', 'rated7'] }
];

/** 0 (nothing yet), then bronze, silver, gold, platinum, diamond, legend. */
export const TIER_COLOURS = ['var(--border)', '#b0753c', '#b9c2cc', '#d9a92e', '#6fd3c4', '#62a8ff', '#b56cff'];

/** The best tier earned in one part of the crest. */
export const sectionTier = (earned: EarnedBadge[] | undefined, keys: BadgeKey[]) =>
  Math.max(0, ...(earned || []).filter(e => keys.includes(e.key)).map(e => e.tier));
