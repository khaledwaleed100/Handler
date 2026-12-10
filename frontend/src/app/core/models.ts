/** Shapes of the data the API returns. Kept in one file so screens stay consistent. */

export type Position = 'GK' | 'DEF' | 'MID' | 'FWD';
export type Attribute = 'pace' | 'attack' | 'passing' | 'defence' | 'physical' | 'goalkeeping';
export const ATTRIBUTES: Attribute[] = ['pace', 'attack', 'passing', 'defence', 'physical', 'goalkeeping'];
export const OUTFIELD_ATTRIBUTES: Attribute[] = ['pace', 'attack', 'passing', 'defence', 'physical'];
export const POSITIONS: Position[] = ['GK', 'DEF', 'MID', 'FWD'];

export type Attributes = Record<Attribute, number>;
export type Badge = 'reliable' | 'mvp' | 'scorer' | 'veteran' | 'streak' | 'unbeaten';
/** Badges earned for good, in the order they're listed. */
export const BADGE_KEYS = ['goals', 'hatTrick', 'topScorer', 'potm', 'totw', 'potw', 'potmo', 'matches', 'streak', 'unbeaten', 'fullMonth', 'cleanSheet', 'duo', 'quick'] as const;
export type BadgeKey = typeof BADGE_KEYS[number];
/** tier: 1 bronze, 2 silver, 3 gold. n: how many so far. */
export interface EarnedBadge { key: BadgeKey; tier: 1 | 2 | 3; n: number }
/** A team's name: the animal of its most common crest and its strongest skill. */
export interface TeamName { animal: PlayerStyle; trait: Attribute }
export type Result = 'W' | 'D' | 'L';

export interface PlayerStats {
  matches: number;
  wins: number;
  draws: number;
  losses: number;
  goals: number;
  mvp: number;
}

/** The crest (animal) shown instead of a rating. */
export type PlayerStyle = 'rocket' | 'finisher' | 'playmaker' | 'wall' | 'engine' | 'keeper' | 'falcon' | 'panther' | 'wolf' | 'tiger' | 'owl' | 'bear' | 'lion' | 'greyhound' | 'buffalo' | 'shark' | 'orca';

/** What everyone can see. The rating fields arrive only for the organizer. */
export interface PublicPlayer {
  _id: string;
  /** In a Team of the Week or Month: what they did in that week or month. */
  period?: { matches: number; goals: number };
  name: string;
  /** Set when you gave them a nickname (`name`): their own name, used when sharing. */
  realName?: string;
  position: Position;
  avatarUrl: string | null;
  style: PlayerStyle;
  stats: PlayerStats;
  form: Result[];
  badges: Badge[];
  earned?: EarnedBadge[];
  /** Matches in a row: played (attendance) and without a loss (unbeaten). */
  streaks?: { attendance: number; unbeaten: number };
  overall?: number;
  level?: number;
  /** 1-15: level and its step (organizer only). */
  tier?: number;
  lockedLevel?: number | null;
  /** Only on yourself: your level as you see it (best this year, never drops). */
  myLevel?: number;
  myTier?: number;
  provisional?: boolean;
  attrs?: Attributes;
}

export interface Reliability {
  onTime: number;
  late: number;
  noShow: number;
  lateDrop: number;
}

/** What a player sees about themselves. */
export interface SelfPlayer extends PublicPlayer {
  /** Their rating went up after their latest match (there is no "down"). */
  rising: boolean;
  reliability: Reliability;
  selfRating?: Attributes;
  peer?: { attrs: Partial<Record<Attribute, number | null>>; raterCount: number } | null;
  resultsSkill?: number;
}

/** One line of the organizer's rating report. */
export interface ReportEntry {
  kind: 'match' | 'level' | 'earlier';
  at: string;
  from?: number;
  to?: number;
  level?: number;
  place?: string;
  result?: Result;
  score?: string;
  goals?: number;
  mvp?: boolean;
  resultEffect?: number;
  peer?: { raters: number; changes: { skill: Attribute; from: number | null; to: number }[] } | null;
}

export interface PlayerReport {
  player: PublicPlayer & { level: number; overall: number };
  entries: ReportEntry[];
}

/** What the organizer sees about a member. */
export interface MemberView extends SelfPlayer {
  role: 'organizer' | 'member';
  contact: { email: string; phone: string | null };
  concernFlag: boolean;
  /** Starred by the organizer (regulars). Only present in the organizer overview. */
  favorite?: boolean;
}

export interface User {
  _id: string;
  name: string;
  email: string;
  role: 'organizer' | 'member';
  phone: string;
  contactConsent: boolean;
  hasPassword: boolean;
  preferences: { theme: 'light' | 'dark'; lang: 'en' | 'ar'; emailNotifications?: boolean };
}

export interface Me {
  user: User;
  player: SelfPlayer | null;
  pushKey?: string | null;
  /** Your private nicknames: player id → nickname. */
  aliases?: Record<string, string>;
}

export type RsvpStatus = 'in' | 'out';
export type NotifyKind = 'ask' | 'remind' | 'soon' | 'message' | 'details';

export interface Attendance {
  player: string;
  state: 'on_time' | 'late' | 'no_show';
  arrivedAt: string | null;
  minutesLate: number;
  dispute: { state: 'none' | 'pending' | 'accepted' | 'rejected'; note: string; at: string | null };
}

export interface Match {
  _id: string;
  place: string;
  mapUrl: string;
  kickoff: string;
  capacity: number;
  /** A new match is created automatically each week. */
  repeatWeekly: boolean;
  status: 'upcoming' | 'completed' | 'cancelled';
  /** Past kick-off: replies are closed and the match is in history (the result may still be missing). */
  kickedOff: boolean;
  rsvp: { confirmed: string[]; waitlist: string[]; out: string[] };
  myRsvp: RsvpStatus | null;
  myPlace: 'confirmed' | 'waitlist' | null;
  teamsPublished: boolean;
  teamA: string[];
  teamB: string[];
  teamNames?: { a: TeamName; b: TeamName } | null;
  score: { a: number; b: number } | null;
  stats: { player: string; goals: number }[];
  mvp: string | null;
  /** The top three of the Player of the Match vote, winner first (empty until the vote is over). */
  mvpTop?: { player: string }[];
  ratings: { closesAt: string; finalized: boolean; myTaskPending: boolean; done: number; total: number } | null;
  myAttendance: Attendance | null;
  attendance?: Attendance[];
  seen?: string[];
  notifications?: { kind: NotifyKind; at: string; recipients: number }[];
  /** What the organizer sent about this match, newest first. `recipients` only for the organizer. */
  messages?: { kind: NotifyKind; at: string; text: string; recipients?: number }[];
}

export interface MatchWithPlayers extends Match {
  players: Record<string, PublicPlayer>;
}

export interface MatchList {
  matches: Match[];
  players: Record<string, PublicPlayer>;
  page: number;
  pages: number;
}

/** One match on the calendar. */
export interface CalendarMatch extends Pick<Match, '_id' | 'place' | 'kickoff' | 'status' | 'capacity' | 'myPlace' | 'score'> {
  confirmed: number;
}

export interface TeamOption {
  teamA: string[];
  teamB: string[];
  strengthA: number;
  strengthB: number;
  balance: number;
  preferencesMet: number;
  preferencesTotal: number;
}

export interface RatingTask {
  matchId: string;
  place: string;
  kickoff: string;
  done: boolean;
  closed: boolean;
  closesAt: string;
  ratees: string[];
  players: Record<string, PublicPlayer>;
  /** Where each bar starts: the player's current level in each skill (never shown as a number). */
  starts: Record<string, Record<Attribute, number>>;
  /** The best player of each skill, for the marker on its bar. */
  benchmarks: Record<Attribute, Benchmark>;
}
export interface Benchmark { player: { _id: string; name: string; avatarUrl: string | null } | null; value: number; auto: boolean }

/** The organizer's view of the votes (he sees who gave which, by name; players are told). */
export type VoteWord = 'below' | 'average' | 'above';
export interface VotePerson { _id: string | null; name: string; avatarUrl: string | null }
export interface VoteView {
  _id: string;
  /** Bar votes: where each bar ended, and where it started. Older votes only have `scores`. */
  levels?: Partial<Record<Attribute, number>>;
  from?: Partial<Record<Attribute, number>>;
  scores: Partial<Record<Attribute, VoteWord>>;
  playAgain: boolean;
  ignored: { at: string; reason: string } | null;
  aboutMe: boolean;
}
export interface VoteMatchRow { _id: string; place: string; kickoff: string; finalized: boolean; raters: number; votes: number; ignored: number }
export interface VoteMatchList { dirty: boolean; ignoredTotal: number; matches: VoteMatchRow[] }
export interface MatchVotes {
  match: { _id: string; place: string; kickoff: string; finalized: boolean };
  raters: { rater: VotePerson; votes: (VoteView & { ratee: VotePerson })[] }[];
}
export interface PlayerVotes {
  player: VotePerson;
  matches: { matchId: string; place: string; kickoff: string; votes: (VoteView & { rater: VotePerson })[] }[];
}
export interface VoteFlag { type: 'harsh' | 'generous' | 'mutual'; rater: VotePerson; ratee: VotePerson; matches: number; diff: number; ignored: boolean; aboutMe: boolean }
export interface RatingChange { playerId: string; name: string; from: number | null; to: number; fromTier: number; toTier: number }

/** "What's new": a message from the organizer. Arabic text is optional. */
export interface AnnouncementContent {
  title: string;
  body: string;
  titleAr: string;
  bodyAr: string;
  createdAt: string;
}
export interface Announcement extends AnnouncementContent {
  _id: string;
  /** Whether I have had it on screen. */
  seen: boolean;
}
/** The organizer's view: how many people have seen it. */
export interface OrganizerAnnouncement extends AnnouncementContent {
  _id: string;
  pushed: boolean;
  emailed: boolean;
  seenCount: number;
  total: number;
  lastRemindedAt: string | null;
}
export interface AnnouncementReader { _id: string; name: string; avatarUrl: string | null; at?: string }
export interface AnnouncementSeen { seen: AnnouncementReader[]; notYet: AnnouncementReader[]; total: number }

export interface Home {
  groupName: string;
  next: MatchWithPlayers | null;
  /** Match day after kick-off: the match being played, or today's result. */
  today?: MatchWithPlayers | null;
  todo: {
    rate: { matchId: string; place: string; kickoff: string; closesAt: string; count: number }[];
    disputes?: number;
    needResult?: { matchId: string; place: string; kickoff: string }[];
  };
}

export interface AttendanceRecord {
  matchId: string;
  place: string;
  kickoff: string;
  state: Attendance['state'];
  arrivedAt: string | null;
  minutesLate: number;
  dispute: Attendance['dispute'];
  canDispute: boolean;
}

export interface Preferences {
  with: string[];
  avoid: string[];
  maxWith: number;
  maxAvoid: number;
}

export interface GroupSettings {
  groupName: string;
  inviteCode: string;
  lateGraceMinutes: number;
  defaultCapacity: number;
  ratingWindowHours: number;
  autoReminders: boolean;
}

export type OrganizerTab = 'hub' | 'today' | 'players' | 'group' | 'inbox';
export type OrganizerSection = 'hub' | 'replies' | 'summary' | 'players' | 'group' | 'inbox' | 'announce';

/** The Organizer hub: one number per tile. */
export interface OrganizerHub {
  counts: { replies: number; members: number; disputes: number; feedback: number; missingResults: number; votes: number };
  latestReplyAt: string | null;
  votes: { type: string; voters: number }[];
}

/** The Organizer page's data. Each tab brings its own part; `names` and `counts` come with every part. */
export interface OrganizerOverview {
  names: Record<string, string>;
  counts: { disputes: number };
  settings: GroupSettings;
  stats: UsageStats;
  /** Players' own match replies, newest first. */
  replies: { matchId: string; place: string; kickoff: string; playerId: string; status: RsvpStatus | 'waitlist'; from?: RsvpStatus | 'waitlist' | null; at: string }[];
  members: (MemberView & { usage: MemberUsage })[];
  disputes: { matchId: string; place: string; kickoff: string; playerId: string; state: string; minutesLate: number; note: string }[];
  feedback: { _id: string; name: string; message: string; at: string }[];
}

export type AwardPeriod = 'month' | 'season' | 'all';

export interface LeaderRow {
  playerId: string;
  value: number;
  played: number;
}

/** The season awards table. */
/** The organizer's weekly summary (Saturday to Friday). */
export interface WeeklySummary {
  week: string;
  start: string;
  end: string;
  /** This week, still going. */
  live?: boolean;
  matches: { place: string; kickoff: string; status: string; score: { a: number; b: number } | null; players: number; playerOfTheMatch: string | null; waited: number; resultMissing: boolean }[];
  attendance: { playerId: string; name: string; matches: number }[];
  missed: { playerId: string; name: string }[];
  late: { name: string; minutes: number; place: string }[];
  noShows: { name: string; place: string }[];
  lateDrops: { name: string; place: string }[];
  ratingRounds: { place: string; kickoff: string; done: number; total: number; closed: boolean }[];
  levelsUp: { playerId: string; name: string; from: number; to: number }[];
  levelsDown: { playerId: string; name: string; from: number; to: number }[];
  teamOfTheWeek: string[] | null;
  newMembers: string[];
  feedback: number;
  next: { place: string; kickoff: string; confirmed: number; capacity: number; waiting: number }[];
}

/** My private progress page. */
export interface Progress {
  level: number;
  tier?: number;
  milestones: { level: number; tier?: number; at: string }[];
  style: PlayerStyle;
  crests: { style: PlayerStyle; at: string }[];
  streaks: { attendance?: number; bestAttendance?: number; unbeaten?: number; bestUnbeaten?: number };
  season: { played: number; ofTotal: number; mvp: number; teamOfTheWeek: number };
  partner: { player: PublicPlayer; together: number; wins: number; isDuo: boolean } | null;
}

export interface Leaders {
  period: AwardPeriod;
  totalMatches: number;
  scorers: LeaderRow[];
  mvps: LeaderRow[];
  attendance: LeaderRow[];
  /** The pair with the best win rate after 5+ matches together. */
  duo: { players: [string, string]; together: number; wins: number } | null;
  players: Record<string, PublicPlayer>;
}

export interface PlayerProfile {
  player: PublicPlayer;
  recent: { matchId: string; place: string; kickoff: string; result: Result; score: string; goals: number; mvp: boolean }[];
}

export interface UsageStats {
  members: number;
  active7: number;
  active30: number;
  pushOn: number;
  emailOn: number;
  pushSetup: boolean;
  emailSetup: boolean;
  google: number;
  replyRate: number | null;
  seenRate: number | null;
  ratingRate: number | null;
  pollTurnout: number | null;
  matchesCounted: number;
}

export interface MemberUsage {
  lastActiveAt: string | null;
  push: boolean;
  email: boolean;
  google: boolean;
  replies: number;
  outOf: number;
}

export interface GoogleSignInResult {
  needsProfile?: boolean;
  signupToken?: string;
  name?: string;
  email?: string;
}
