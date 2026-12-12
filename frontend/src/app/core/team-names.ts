/**
 * Every match gets a pair of side names from a short list, the same for everyone who opens it.
 * Falls back to Team A / Team B when there's no match to go by.
 */
const PAIRS = 6;

const pairFor = (matchId: string) => [...matchId].reduce((sum, c) => sum + c.charCodeAt(0), 0) % PAIRS;

export const teamTitle = (t: (key: string) => string, matchId: string | null | undefined, which: 'a' | 'b') =>
  matchId ? t(`tname.${pairFor(matchId)}${which}`) : t(which === 'a' ? 'match.teamA' : 'match.teamB');
