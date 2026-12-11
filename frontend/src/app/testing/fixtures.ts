import { Attributes, MatchWithPlayers, PublicPlayer } from '../core/models';

/** Test data builders. Only imported by *.spec.ts files, so never part of the app bundle. */

export const attrs = (over: Partial<Attributes> = {}): Attributes => ({
  pace: 60, attack: 60, passing: 60, defence: 60, physical: 60, goalkeeping: 60, ...over
});

export const player = (id: string, over: Partial<PublicPlayer> = {}): PublicPlayer => ({
  _id: id,
  name: id.toUpperCase(),
  position: 'MID',
  avatarUrl: null,
  style: 'engine',
  stats: { matches: 0, wins: 0, draws: 0, losses: 0, goals: 0, mvp: 0 },
  form: [],
  badges: [],
  ...over
});

export const match = (over: Partial<MatchWithPlayers> = {}): MatchWithPlayers => ({
  _id: 'm1',
  place: 'Five Arena',
  mapUrl: '',
  kickoff: new Date(Date.now() + 2 * 86400000).toISOString(),
  capacity: 10,
  repeatWeekly: false,
  status: 'upcoming',
  kickedOff: false,
  rsvp: { confirmed: [], waitlist: [], out: [] },
  myRsvp: null,
  myPlace: null,
  teamsPublished: false,
  teamA: [],
  teamB: [],
  teamNames: null,
  score: null,
  stats: [],
  mvp: null,
  ratings: null,
  myAttendance: null,
  players: {},
  ...over
});

/** A promise plus its resolve/reject, to hold a fake server answer until the test lets it go. */
export function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
