import { Attribute, PlayerStyle, PublicPlayer, TeamName } from './models';

/**
 * Team names from the players: the animal of a side's most common crest and an adjective for its
 * strongest skill ("Swift Sharks"). Same rules as the server (backend services/teamNames.js);
 * this copy names the organizer's draft while teams are being moved around.
 */
const OUTFIELD: Attribute[] = ['pace', 'attack', 'passing', 'defence', 'physical'];
const STYLE_ORDER: PlayerStyle[] = ['rocket', 'finisher', 'playmaker', 'wall', 'engine', 'keeper', 'falcon', 'panther', 'wolf', 'tiger', 'owl', 'bear', 'lion', 'greyhound', 'buffalo', 'shark', 'orca'];
const SKILL_OF_STYLE: Record<PlayerStyle, Attribute> = { rocket: 'pace', finisher: 'attack', playmaker: 'passing', wall: 'defence', engine: 'physical', keeper: 'goalkeeping', falcon: 'pace', panther: 'pace', wolf: 'attack', tiger: 'attack', owl: 'passing', bear: 'defence', lion: 'physical', greyhound: 'pace', buffalo: 'pace', shark: 'attack', orca: 'passing' };

const side = (members: PublicPlayer[]) => {
  const skills = OUTFIELD
    .map(skill => ({ skill, avg: members.reduce((s, m) => s + (m.attrs?.[skill] ?? 60), 0) / (members.length || 1) }))
    .sort((a, b) => b.avg - a.avg || OUTFIELD.indexOf(a.skill) - OUTFIELD.indexOf(b.skill))
    .map(x => x.skill);
  const counts = new Map<PlayerStyle, number>();
  for (const m of members) counts.set(m.style, (counts.get(m.style) || 0) + 1);
  const rank = (s: PlayerStyle) => { const i = skills.indexOf(SKILL_OF_STYLE[s]); return i < 0 ? 99 : i; };
  const styles = [...counts.keys()].sort((a, b) => counts.get(b)! - counts.get(a)! || rank(a) - rank(b) || STYLE_ORDER.indexOf(a) - STYLE_ORDER.indexOf(b));
  return { skills, styles };
};

/** Names for two sides; null until both have players (or without ratings to go on). */
export const nameTeams = (teamA: PublicPlayer[], teamB: PublicPlayer[]): { a: TeamName; b: TeamName } | null => {
  if (!teamA.length || !teamB.length || !teamA.concat(teamB).every(p => p.attrs)) return null;
  const a = side(teamA);
  const b = side(teamB);
  const nameA: TeamName = { animal: a.styles[0], trait: a.skills[0] };
  const nameB: TeamName = { animal: b.styles[0], trait: b.skills[0] };
  if (nameA.animal === nameB.animal && nameA.trait === nameB.trait) nameB.trait = b.skills[1];
  return { a: nameA, b: nameB };
};

/** "Swift Sharks" (or "القروش السريعة"); falls back to Team A / Team B. */
export const teamTitle = (t: (key: string, params?: Record<string, string | number>) => string, names: { a: TeamName; b: TeamName } | null | undefined, which: 'a' | 'b') => {
  const n = names?.[which];
  if (!n) return t(which === 'a' ? 'match.teamA' : 'match.teamB');
  return t('tname.format', { trait: t('tname.' + n.trait), animal: t('tname.' + n.animal) });
};
