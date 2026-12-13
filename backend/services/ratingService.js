/**
 * Rating engine: pure functions, no database. Unit-tested in tests/ratingService.test.js.
 *
 * A player's overall comes from three sources:
 *
 *   1. Skills. They start from the self-rating, pulled halfway towards average (60), and
 *      goalkeeping starts at 50 for everyone. After every match, teammates answer
 *      Below / Average / Above for each skill, and each skill moves LEARNING_RATE (20%) of the
 *      way towards what they said. Answers are combined with a rater-weighted mean that ignores
 *      the extremes, so a single revenge rating or a friend inflating a friend counts for little.
 *   2. Results (Elo): wins, losses and goal difference. Can't be gamed, but shared by the whole
 *      team, so it only counts for RESULTS_SHARE once a player has 5 matches.
 *   3. Attendance: up to ATTENDANCE_BONUS for playing the group's recent matches.
 *
 * On top of that, an optional organizer adjustment (-5..+5) that fades over 5 matches.
 */
import { ATTRIBUTES } from '../models/Player.js';

export const NEUTRAL = 60;
/** Goalkeeping starts here for everyone, whatever they said at sign-up, and only teammates move it. */
export const GK_START = 50;
/** Distinct raters needed before peer data is shown to the player (anonymity). */
export const MIN_RATERS = 4;
/** Raise this when the rules below change: everyone is recalculated once when the server starts. */
export const RULES_VERSION = 7;
/** Max rise of the overall per match, and max fall per week (however many matches were played). */
export const MAX_STEP_PER_MATCH = 3;
/** How far a skill moves towards what teammates said, per match. */
export const LEARNING_RATE = 0.2;
/**
 * Bar votes: a voter moves a bar for each skill, starting from where the player stands, between BAR_MIN and
 * BAR_MAX (nobody is at zero, nobody at 99). They are moves from the current value, so they count for more per match.
 */
export const BAR_MIN = 25;
export const BAR_MAX = 95;
export const BAR_LEARNING_RATE = 0.35;
/** What each answer stands for on the 1-99 scale. */
export const ANSWER = { below: 53, average: 65, above: 77 };
/** Points added for playing all of the group's matches in the last ATTENDANCE_WEEKS weeks. */
export const ATTENDANCE_BONUS = 3;
export const ATTENDANCE_WEEKS = 8;
/**
 * Attendance only counts in full once there are this many group matches to judge it by: with fewer, the
 * share is scaled down, so one match can't hand out (or take away) the whole bonus.
 */
export const ATTENDANCE_RAMP = 5;
/** 0-1: the share of the group's recent matches played, scaled by how many there were to judge by. */
export const attendanceScore = (played, available) => (available > 0 ? (played / available) * Math.min(1, available / ATTENDANCE_RAMP) : 0);
/**
 * Share of the rating that comes from team results, once a player has 5 matches.
 * Kept small: results are shared by the whole team, so they can't see the defender
 * or the pass before the assist. Teammates' ratings carry the rest.
 */
export const RESULTS_SHARE = 0.2;

const OUTFIELD = ['pace', 'attack', 'passing', 'defence', 'physical'];

/** Levels the organizer can lock a player to, and the rating each one stands for. */
// The top answer is 77, so the lines sit where steady answers settle: all Average with full
// attendance is Core, mostly Above is Legend.
export const LEVEL_OVERALL = { 1: 52, 2: 59, 3: 65, 4: 70, 5: 76 };
export const levelOf = (overall) => (overall < 56 ? 1 : overall < 62 ? 2 : overall < 68 ? 3 : overall < 73 ? 4 : 5);
/** Each level has three steps (I, II, III), so 15 tiers in all. A locked level sits on its middle step. */
const LEVEL_BANDS = { 1: [50, 56], 2: [56, 62], 3: [62, 68], 4: [68, 73], 5: [73, 80] };
export const stepOf = (overall) => {
    const [lo, hi] = LEVEL_BANDS[levelOf(overall)];
    return Math.min(3, Math.max(1, 1 + Math.floor((3 * (overall - lo)) / (hi - lo))));
};
/** 1-15: (level - 1) * 3 + step. */
export const tierOf = (overall) => (levelOf(overall) - 1) * 3 + stepOf(overall);

export const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

/**
 * An answer → the 1-99 scale. Answers are stored as 2 (below), 3 (average) and 4 (above);
 * older 1-5 taps count as the nearest one, so 1 is below and 5 is above.
 */
export const tapToAttr = (s) => (s <= 2 ? ANSWER.below : s === 3 ? ANSWER.average : ANSWER.above);

/**
 * What one vote says about one skill, on the 1-99 scale: the bar position (`levels`), or for older
 * votes the nearest of Below / Average / Above (`scores`). null when the vote didn't answer that skill.
 */
export const answerValue = (rating, skill) => {
    const bar = rating?.levels?.[skill];
    if (Number.isFinite(bar)) return bar;
    const tap = rating?.scores?.[skill];
    return tap ? tapToAttr(tap) : null;
};

/**
 * Voters who always move the bars the same way (everyone up by 8, everyone down by 6) are being generous or
 * harsh as a habit. Returns (raterId) => their average move, once they have enough votes to tell.
 */
export const BIAS_MIN_ANSWERS = 24;
export const raterBiases = (ratings) => {
    const sums = new Map();
    for (const r of ratings) {
        if (!r.levels || !r.from) continue;
        const s = sums.get(String(r.rater)) || { sum: 0, n: 0 };
        for (const a of ATTRIBUTES) {
            if (Number.isFinite(r.levels[a]) && Number.isFinite(r.from[a])) { s.sum += r.levels[a] - r.from[a]; s.n += 1; }
        }
        sums.set(String(r.rater), s);
    }
    return (rater) => { const s = sums.get(String(rater)); return s && s.n >= BIAS_MIN_ANSWERS ? s.sum / s.n : 0; };
};

/**
 * Mean with outliers removed. Drops the top and bottom 15% once there are
 * at least 5 values; with fewer, uses the median, which already ignores extremes.
 * Values can carry weights: [{ v, w }].
 */
export const robustMean = (items) => {
    const list = items.map(x => (typeof x === 'number' ? { v: x, w: 1 } : x)).filter(x => Number.isFinite(x.v));
    if (list.length === 0) return null;
    list.sort((a, b) => a.v - b.v);
    if (list.length < 5) {
        const mid = Math.floor(list.length / 2);
        return list.length % 2 ? list[mid].v : (list[mid - 1].v + list[mid].v) / 2;
    }
    const cut = Math.max(1, Math.floor(list.length * 0.15));
    const kept = list.slice(cut, list.length - cut);
    const wSum = kept.reduce((s, x) => s + x.w, 0);
    return kept.reduce((s, x) => s + x.v * x.w, 0) / wSum;
};

/**
 * How much each rater counts: raters who keep disagreeing with what everyone else says about
 * the same players (in either direction) count for less, down to 40%.
 * ratings: [{ rater, ratee, scores }]. Returns (raterId) => weight.
 */
export const raterWeights = (ratings) => {
    const byRatee = new Map();
    for (const r of ratings) {
        const key = String(r.ratee);
        if (!byRatee.has(key)) byRatee.set(key, []);
        byRatee.get(key).push(r);
    }
    const consensus = new Map();
    for (const [ratee, list] of byRatee) {
        consensus.set(ratee, Object.fromEntries(ATTRIBUTES.map(a => [a, robustMean(list.map(r => answerValue(r, a)).filter(x => x !== null))])));
    }
    const deviation = new Map();
    for (const r of ratings) {
        const c = consensus.get(String(r.ratee));
        const d = deviation.get(String(r.rater)) || { sum: 0, n: 0 };
        for (const a of ATTRIBUTES) {
            const v = answerValue(r, a);
            // Bars spread over about three times the range of the three old choices, so a gap counts for a third.
            if (v !== null && c[a] !== null) { d.sum += Math.abs(v - c[a]) * (r.levels ? 0.34 : 1); d.n += 1; }
        }
        deviation.set(String(r.rater), d);
    }
    return (rater) => {
        const d = deviation.get(String(rater));
        if (!d || d.n < 3) return 1; // not enough history to judge
        return clamp(1 / (1 + Math.max(0, d.sum / d.n - 8) / 15), 0.4, 1);
    };
};

/** Where a new player's skills start: the self-rating pulled halfway to average; goalkeeping at 50. */
export const startSkills = (selfRating = {}) => {
    const skills = Object.fromEntries(ATTRIBUTES.map(a => [a, NEUTRAL + ((selfRating[a] ?? NEUTRAL) - NEUTRAL) * 0.5]));
    skills.goalkeeping = GK_START;
    return skills;
};

/** A skill moves at most this far after one match (5 points = 0.5 on the 0-10 scale). */
export const MAX_SKILL_STEP = 5;
/**
 * A vote within SOFT_GAP of what the others said counts in full (20 points is 2.0 on the 0-10 scale: honest
 * voters often differ by that much). Further off it counts less: every SOFT_SCALE points beyond the gap adds
 * one more share to the weight's divisor, down to the floor.
 */
export const SOFT_GAP = 20;
export const SOFT_SCALE = 10;
export const SOFT_FLOOR = 0.2;

const median = (values) => {
    const list = [...values].sort((a, b) => a - b);
    const mid = Math.floor(list.length / 2);
    return list.length % 2 ? list[mid] : (list[mid - 1] + list[mid]) / 2;
};
const softness = (gap) => (gap <= SOFT_GAP ? 1 : Math.max(SOFT_FLOOR, 1 / (1 + (gap - SOFT_GAP) / SOFT_SCALE)));
const mean = (values) => values.reduce((s, v) => s + v, 0) / values.length;

/**
 * One match's answers about one player, boiled down to numbers that name nobody, so the votes
 * themselves can be erased. Replaying a summary (applySummary) gives the same skills every time.
 *
 * For each skill: `said` is where the voters put it and `rate` how far the skill moves towards it.
 * A vote far from the others (and from where the player stands) is softened, never dropped, and fewer
 * voters move a skill less: rate × n / (n + 2). `legacy` keeps the old maths, for matches rated
 * before these rules. `score` is the match rating: the average of the votes.
 */
export const summarizeVotes = (skills, answers, { weightOf = () => 1, biasOf = () => 0, legacy = false } = {}) => {
    const bars = answers.filter(r => r.levels).length * 2 > answers.length;
    const base = bars ? BAR_LEARNING_RATE : LEARNING_RATE;
    const summary = { said: {}, rate: {}, cap: legacy ? null : MAX_SKILL_STEP, score: null, votes: answers.length, softened: 0, gkSum: 0, gkN: 0, noPlayAgain: 0 };
    const soft = new Set();
    for (const a of ATTRIBUTES) {
        const given = answers.map((r, i) => {
            const v = answerValue(r, a);
            if (v === null) return null;
            return { i, v: r.levels ? clamp(v - 0.5 * biasOf(r.rater), BAR_MIN, BAR_MAX) : v, w: weightOf(r.rater) };
        }).filter(Boolean);
        if (!given.length) continue;
        if (legacy) {
            summary.said[a] = robustMean(given);
            summary.rate[a] = base;
            continue;
        }
        const current = skills[a] ?? NEUTRAL;
        const weighted = given.map(x => {
            const s = softness(Math.abs(x.v - median([...given.filter(o => o !== x).map(o => o.v), current])));
            if (s < 1) soft.add(x.i);
            return { v: x.v, w: x.w * s };
        });
        summary.said[a] = weighted.reduce((t, x) => t + x.v * x.w, 0) / weighted.reduce((t, x) => t + x.w, 0);
        summary.rate[a] = base * given.length / (given.length + 2);
    }
    summary.softened = soft.size;
    const perVote = [];
    for (const r of answers) {
        const values = ATTRIBUTES.map(a => answerValue(r, a)).filter(v => v !== null);
        if (values.length) perVote.push({ v: mean(values), w: weightOf(r.rater) });
        const gk = answerValue(r, 'goalkeeping');
        if (gk !== null) { summary.gkSum += gk; summary.gkN += 1; }
        if (r.playAgain === false) summary.noPlayAgain += 1;
    }
    if (perVote.length) {
        const weighted = perVote.map((x, i) => {
            const others = perVote.filter((_, j) => j !== i).map(o => o.v);
            return { v: x.v, w: x.w * (legacy || !others.length ? 1 : softness(Math.abs(x.v - median(others)))) };
        });
        summary.score = weighted.reduce((t, x) => t + x.v * x.w, 0) / weighted.reduce((t, x) => t + x.w, 0);
    }
    return summary;
};

/** Moves each skill towards what a match summary says, never further than its cap. Returns the new skills (unrounded). */
export const applySummary = (skills, summary) => {
    const next = { ...skills };
    for (const a of ATTRIBUTES) {
        const said = summary.said?.[a];
        if (!Number.isFinite(said)) continue;
        const step = summary.rate[a] * (said - next[a]);
        next[a] += summary.cap ? clamp(step, -summary.cap, summary.cap) : step;
    }
    return next;
};

/**
 * One match's answers about one player, applied to their skills. A skill nobody answered stays where it is.
 * answers: [{ rater, scores | levels }]. biasOf(rater) is a voter's habit of moving bars up or down; half of it is
 * taken off their bar votes.
 */
export const learnSkills = (skills, answers, weightOf = () => 1, biasOf = () => 0) =>
    applySummary(skills, summarizeVotes(skills, answers, { weightOf, biasOf }));

/**
 * "Several people aren't enjoying games with this player": at least 3 "wouldn't play again" answers
 * that are at least 40% of the votes. Takes match summaries, which don't say who answered.
 */
export const hasConcern = (summaries) => {
    const negatives = summaries.reduce((t, m) => t + (m.noPlayAgain || 0), 0);
    const votes = summaries.reduce((t, m) => t + (m.votes || 0), 0);
    return negatives >= 3 && negatives / votes >= 0.4;
};

// ── Results (Elo) ─────────────────────────────────────────────────────────

export const ELO_START = 1000;

/** Elo → 1-99 skill. 1000 = 60; every 80 Elo points ≈ 10 skill points. */
export const eloToSkill = (elo) => clamp(NEUTRAL + (elo - ELO_START) / 8, 1, 99);

/**
 * Elo change for one match. Every player on a team moves by the same amount
 * (scaled by their own K: new players move faster).
 * Returns Map(playerId → delta).
 */
export const eloDeltas = ({ teamA, teamB, scoreA, scoreB, eloOf, matchesOf }) => {
    const deltas = new Map();
    if (!teamA.length || !teamB.length) return deltas;
    const avg = (team) => team.reduce((s, id) => s + eloOf(id), 0) / team.length;
    const expectedA = 1 / (1 + 10 ** ((avg(teamB) - avg(teamA)) / 400));
    const resultA = scoreA > scoreB ? 1 : scoreA === scoreB ? 0.5 : 0;
    const gd = Math.abs(scoreA - scoreB);
    const margin = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8;
    const k = (id) => (matchesOf(id) < 10 ? 32 : 20);

    for (const id of teamA) deltas.set(String(id), k(id) * margin * (resultA - expectedA));
    for (const id of teamB) deltas.set(String(id), k(id) * margin * ((1 - resultA) - (1 - expectedA)));
    return deltas;
};

// ── Putting it together ───────────────────────────────────────────────────

/** Everyone plays everywhere in five-a-side, so all six skills count equally. */
export const skillScore = (attrs) => ATTRIBUTES.reduce((sum, a) => sum + attrs[a], 0) / ATTRIBUTES.length;

/**
 * The overall a player is heading for.
 *
 * input: { skills, elo, matches, attendance (0-1 share of the group's recent matches played),
 *          raterCount, adjustment: { value, matchesAtSet } }   (adjustment: older organizer corrections, fading out)
 * returns: { attrs, overall, provisional }
 */
export const computeRatings = ({ skills = startSkills(), elo = ELO_START, matches = 0, attendance = 0, raterCount = 0, adjustment = {} }) => {
    const attrs = Object.fromEntries(ATTRIBUTES.map(a => [a, clamp(Math.round(skills[a] ?? NEUTRAL), BAR_MIN, BAR_MAX)]));
    const eloWeight = RESULTS_SHARE * clamp(matches / 5, 0, 1);
    const base = (1 - eloWeight) * ATTRIBUTES.reduce((sum, a) => sum + (skills[a] ?? NEUTRAL), 0) / ATTRIBUTES.length + eloWeight * eloToSkill(elo);

    const sinceAdjust = matches - (adjustment.matchesAtSet || 0);
    const adj = (adjustment.value || 0) * clamp(1 - sinceAdjust / 5, 0, 1);

    return {
        attrs,
        overall: clamp(Math.round(base + ATTENDANCE_BONUS * clamp(attendance, 0, 1) + adj), 1, 99),
        provisional: raterCount < MIN_RATERS
    };
};

/**
 * The visible overall after a match: it rises at most MAX_STEP_PER_MATCH per match, and falls
 * at most MAX_STEP_PER_MATCH per week however many matches were played that week.
 * base: where it stood before this match; weekBase: where it stood when the week began.
 */
export const nextOverall = (base, weekBase, target) =>
    Math.min(base + MAX_STEP_PER_MATCH, Math.max(target, base - MAX_STEP_PER_MATCH, weekBase - MAX_STEP_PER_MATCH));

/** Weight of the results (Elo) part once a player has played `matches` matches: it grows to RESULTS_SHARE at 5. */
export const resultsWeight = (matches) => RESULTS_SHARE * clamp(matches / 5, 0, 1);

/**
 * An older organizer correction as it stands after `matches` matches: nothing before it was set,
 * the full value at that point (at least from the first match), then fading out over 5 matches.
 */
export const adjustmentAt = (adjustment = {}, matches) => {
    const setAt = Math.max(adjustment.matchesAtSet || 0, 1);
    return matches < setAt ? 0 : (adjustment.value || 0) * clamp(1 - (matches - (adjustment.matchesAtSet || 0)) / 5, 0, 1);
};

/**
 * What ONE match did to a player's overall, in rating points (10 points = 1.0 on the 0-10 scale), itemized.
 * It depends on nothing but that match: how the result moved Elo, how that match's votes moved the skills,
 * what that match did to attendance, and the fade of an older correction. Earlier matches are not in it.
 *
 *   resultDelta     the Elo change of this match (0 if there was none)
 *   matchesAfter    matches played, this one included
 *   skillsBefore/After   skills around this match's votes (omit if its votes are not counted yet)
 *   attendanceBefore/After   0-1 share of the group's recent matches played, as of the previous and this match
 */
export const matchEffect = ({ resultDelta = 0, matchesAfter, skillsBefore, skillsAfter, attendanceBefore = 0, attendanceAfter = 0, adjustment = {} }) => {
    const weight = resultsWeight(matchesAfter);
    const result = (resultDelta / 8) * weight;
    const skills = skillsBefore && skillsAfter ? (1 - weight) * (skillScore(skillsAfter) - skillScore(skillsBefore)) : 0;
    const attendance = ATTENDANCE_BONUS * (clamp(attendanceAfter, 0, 1) - clamp(attendanceBefore, 0, 1));
    const fade = adjustmentAt(adjustment, matchesAfter) - adjustmentAt(adjustment, matchesAfter - 1);
    return { result, skills, attendance, adjustment: fade, total: result + skills + attendance + fade };
};

/**
 * A player's overall, match by match. Starts at `start` and each match adds only its own effect
 * (see matchEffect), limited to MAX_STEP_PER_MATCH a match and to a fall of MAX_STEP_PER_MATCH a week.
 * What the limits held back is dropped, never carried into the next match.
 *
 * events, oldest first:
 *   { kind: 'match', week, effects }   effects as returned by matchEffect
 *   { kind: 'level', to }              the organizer locked the player to a level: the overall becomes `to`
 *                                      and matches don't move it until a 'release'
 *   { kind: 'release' }                the lock ends; the overall carries on from where it stands
 * Returns { lines: [{ index, from, to, effects, limited }], overall } (unrounded; index is the event's position).
 */
export const replayOverall = (start, events) => {
    let current = start, weekBase = start, week = null, locked = false;
    const lines = [];
    events.forEach((e, index) => {
        if (e.kind === 'level') { current = e.to; weekBase = e.to; week = null; locked = true; return; }
        if (e.kind === 'release') { locked = false; return; }
        if (locked) return;
        if (e.week !== week) { week = e.week; weekBase = current; }
        const wanted = current + e.effects.total;
        const to = nextOverall(current, weekBase, wanted);
        lines.push({ index, from: current, to, effects: e.effects, limited: Math.abs(to - wanted) > 1e-9 });
        current = to;
    });
    return { lines, overall: current };
};

/** Weeks run Saturday to Friday on the group's clock. Returns the Saturday as "2026-12-05". */
export const weekOf = (date, timeZone = process.env.TZ_DISPLAY || 'Africa/Cairo') => {
    const local = new Date(new Date(date).toLocaleString('en-US', { timeZone }));
    const saturday = new Date(local.getFullYear(), local.getMonth(), local.getDate() - ((local.getDay() + 1) % 7));
    return `${saturday.getFullYear()}-${String(saturday.getMonth() + 1).padStart(2, '0')}-${String(saturday.getDate()).padStart(2, '0')}`;
};

/** Moves a visible number towards its target by at most `max`. */
export const stepTowards = (current, target, max = MAX_STEP_PER_MATCH) =>
    current + clamp(target - current, -max, max);

/**
 * Splits rating work after a match: each player rates `perRater` others,
 * and everyone receives the same number of ratings.
 * Circular assignment over a shuffled list.
 */
export const assignRatings = (playerIds, perRater = 4, random = Math.random) => {
    const ids = [...playerIds].map(String);
    for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [ids[i], ids[j]] = [ids[j], ids[i]];
    }
    const k = Math.min(perRater, ids.length - 1);
    return ids.map((rater, i) => ({
        rater,
        ratees: Array.from({ length: k }, (_, step) => ids[(i + step + 1) % ids.length])
    }));
};

export { OUTFIELD };
