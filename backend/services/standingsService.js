/**
 * Recomputes every player's numbers from the source data.
 *
 * Instead of adding and subtracting stats as things change (which drifts and
 * breaks when a result is edited), this replays all completed matches in order.
 * A friends' group has at most a few hundred matches, so this takes milliseconds.
 */
import Player from '../models/Player.js';
import Match from '../models/Match.js';
import PeerRating, { COUNTED } from '../models/PeerRating.js';
import RatingHistory from '../models/RatingHistory.js';
import Settings from '../models/Settings.js';
import { refreshBadges } from './badgeService.js';
import { AWARD_MIN_SCORE, matchRatings, podium } from './matchRatings.js';
import {
    ATTENDANCE_WEEKS, ELO_START, attendanceScore, RULES_VERSION, computeRatings, eloDeltas, hasConcern, summarizeVotes,
    applySummary, clamp, tierOf, matchEffect, replayOverall, raterBiases, raterWeights, startSkills, targetOverall, weekOf
} from './ratingService.js';

/** Players marked as no-show for a match (unless they disputed it and the organizer accepted): they weren't there, so the match isn't theirs. */
export const absentFrom = (m) => new Set((m.attendance || [])
    .filter(a => a.state === 'no_show' && a.dispute?.state !== 'accepted')
    .map(a => String(a.player)));

/** The top three of the old "pick the best player" vote, its winner first. */
const legacyPodium = (m) => {
    if (!m.mvp) return [];
    const votes = new Map();
    for (const v of m.mvpVotes || []) votes.set(String(v.for), (votes.get(String(v.for)) || 0) + 1);
    const winner = String(m.mvp);
    const rest = [...votes.keys()].filter(id => id !== winner).sort((a, b) => votes.get(b) - votes.get(a));
    return [winner, ...rest].slice(0, 3);
};

const emptyState = () => ({
    elo: ELO_START,
    stats: { matches: 0, wins: 0, draws: 0, losses: 0, goals: 0, mvp: 0 },
    form: [],
    reliability: { onTime: 0, late: 0, noShow: 0, lateDrop: 0 },
    playedMatches: [],
    playedAt: [],
    // One entry per match played: the Elo change it made and how many matches that made.
    log: [],
    // What each match's votes did to the skills: matchId → { before, after, peer }.
    skillSteps: new Map()
});

const round2 = (x) => Math.round(x * 100) / 100;
const roundSkills = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Math.round(v)]));

/**
 * Safe to call any number of times: everything is replayed from the saved matches, and each match
 * moves a player's rating only by its own effect (result, that match's votes, attendance), by at most
 * MAX_STEP_PER_MATCH. What that limit holds back is dropped, never carried into the next match.
 *
 * Votes: once a match's rating round is over, the votes are boiled down to a summary that names
 * nobody (see summarizeVotes) and erased. Matches rated before that was introduced keep their votes,
 * counted with the old maths, until eraseVotes is run.
 *
 * Options:
 *   dryRun         change nothing; return who would change, as [{ playerId, name, from, to }].
 *   persistLegacy  also summarise and erase the votes of matches rated under the old rules.
 * Returns the list of players whose rating changed.
 */
const recompute = async ({ dryRun = false, persistLegacy = false } = {}) => {
    const players = await Player.find();
    if (players.length === 0) return [];
    const changes = [];

    const state = new Map(players.map(p => [String(p._id), emptyState()]));
    const get = (id) => state.get(String(id));

    const matches = await Match.find({ status: 'completed' }).sort({ kickoff: 1 }).select('+peerSummary').lean();

    for (const m of matches) {
        // Someone marked as a no-show wasn't there: no result, Elo, goals or attendance for them.
        const absent = absentFrom(m);
        const teamA = m.teamA.map(String).filter(id => state.has(id) && !absent.has(id));
        const teamB = m.teamB.map(String).filter(id => state.has(id) && !absent.has(id));
        const scoreA = m.score?.a ?? 0;
        const scoreB = m.score?.b ?? 0;

        const deltas = eloDeltas({
            teamA, teamB, scoreA, scoreB,
            eloOf: id => get(id).elo,
            matchesOf: id => get(id).stats.matches
        });
        for (const [id, d] of deltas) get(id).elo += d;

        const result = (id, onA) => {
            if (scoreA === scoreB) return 'D';
            return (scoreA > scoreB) === onA ? 'W' : 'L';
        };
        for (const [team, onA] of [[teamA, true], [teamB, false]]) {
            for (const id of team) {
                const s = get(id);
                const r = result(id, onA);
                s.stats.matches += 1;
                if (r === 'W') s.stats.wins += 1;
                else if (r === 'D') s.stats.draws += 1;
                else s.stats.losses += 1;
                s.form.push(r);
                s.playedMatches.push(String(m._id));
                s.playedAt.push(new Date(m.kickoff));
                s.log.push({ match: String(m._id), at: new Date(m.kickoff), resultDelta: deltas.get(id) ?? 0, matchesAfter: s.stats.matches });
            }
        }

        for (const st of m.stats || []) {
            const s = get(st.player);
            if (!s || absent.has(String(st.player))) continue;
            s.stats.goals += st.goals || 0;
        }

        // Punctuality. Players nobody checked in count as on time (benefit of the doubt).
        const marked = new Set();
        for (const a of m.attendance || []) {
            const s = get(a.player);
            if (!s) continue;
            marked.add(String(a.player));
            const accepted = a.dispute?.state === 'accepted';
            if (a.state === 'no_show' && !accepted) s.reliability.noShow += 1;
            else if (a.state === 'late' && !accepted) s.reliability.late += 1;
            else s.reliability.onTime += 1;
        }
        for (const id of [...teamA, ...teamB]) {
            if (!marked.has(id)) get(id).reliability.onTime += 1;
        }
    }

    // Late drop-outs count for any match whose kickoff has passed.
    const withDrops = await Match.find({ 'lateDrops.0': { $exists: true }, kickoff: { $lte: new Date() } })
        .select('lateDrops').lean();
    for (const m of withDrops) {
        for (const d of m.lateDrops) {
            const s = get(d.player);
            if (s) s.reliability.lateDrop += 1;
        }
    }

    // Teammates' answers, only from matches whose rating window has closed, replayed match by match.
    // A match either has its summary already, or still has its votes to make one from.
    const finalized = matches.filter(m => m.ratingsFinalized);
    const unsummarized = finalized.filter(m => !m.ratingsSummarized);
    const votes = await PeerRating.find({ match: { $in: unsummarized.map(m => m._id) }, ...COUNTED })
        .select('match rater ratee scores levels from playAgain')
        .lean();
    const byMatch = new Map();
    for (const r of votes) {
        const m = byMatch.get(String(r.match)) || new Map();
        m.set(String(r.ratee), [...(m.get(String(r.ratee)) || []), r]);
        byMatch.set(String(r.match), m);
    }
    // Old matches were judged with voter habits measured across all of them together.
    const oldIds = new Set(unsummarized.filter(m => !(m.voteRules >= 2)).map(m => String(m._id)));
    const oldVotes = votes.filter(r => oldIds.has(String(r.match)));
    const oldRules = { weightOf: raterWeights(oldVotes), biasOf: raterBiases(oldVotes), legacy: true };

    const skills = new Map(players.map(p => [String(p._id), startSkills(p.selfRating?.toObject ? p.selfRating.toObject() : p.selfRating)]));
    const learned = new Map(); // player → { votes, gkSum, gkN, lastMatch, before, after, last, summaries }
    const toStore = [];
    for (const m of finalized) {
        let summaries = m.peerSummary || [];
        if (!m.ratingsSummarized) {
            const absent = absentFrom(m);
            // Votes by or about someone who wasn't there don't count.
            const received = new Map([...(byMatch.get(String(m._id)) || new Map())]
                .filter(([ratee]) => !absent.has(ratee))
                .map(([ratee, answers]) => [ratee, answers.filter(r => !absent.has(String(r.rater)))]));
            const own = [...received.values()].flat();
            const rules = m.voteRules >= 2 ? { weightOf: raterWeights(own), biasOf: raterBiases(own), v3: m.voteRules >= 3, v4: m.voteRules >= 4 } : oldRules;
            summaries = [...received].filter(([ratee, answers]) => skills.has(ratee) && answers.length)
                .map(([ratee, answers]) => ({ player: ratee, ...summarizeVotes(skills.get(ratee), answers, rules) }));
            const ratings = matchRatings(summaries);
            // Under the current rules the ratings decide Player of the Match; old matches keep their winner.
            if (m.voteRules >= 2) {
                m.mvpTop = podium(ratings, m.stats, m.voteRules >= 4 ? { min: AWARD_MIN_SCORE } : {});
                m.mvp = m.mvpTop[0] ?? null;
            } else {
                m.mvpTop = m.mvpTop?.length ? m.mvpTop : legacyPodium(m);
            }
            if (m.voteRules >= 2 || persistLegacy) toStore.push({ match: m._id, summaries, playerRatings: ratings, mvp: m.mvp, mvpTop: m.mvpTop });
        }
        if (m.mvp && get(m.mvp)) get(m.mvp).stats.mvp += 1;
        const absentNow = absentFrom(m);
        for (const summary of summaries) {
            const ratee = String(summary.player);
            if (!skills.has(ratee) || absentNow.has(ratee)) continue;
            const l = learned.get(ratee) || { votes: 0, gkSum: 0, gkN: 0, summaries: [] };
            const before = skills.get(ratee);
            const after = applySummary(before, summary);
            skills.set(ratee, after);
            get(ratee).skillSteps.set(String(m._id), {
                before, after,
                peer: { before: roundSkills(before), after: roundSkills(after), raters: summary.votes, softened: summary.softened, score: summary.score }
            });
            l.votes += summary.votes;
            l.gkSum += summary.gkSum;
            l.gkN += summary.gkN;
            l.summaries.push({ match: String(m._id), votes: summary.votes, noPlayAgain: summary.noPlayAgain });
            Object.assign(l, { lastMatch: String(m._id), before, after, last: summary });
            learned.set(ratee, l);
        }
    }

    // Attendance as of a moment: the share of the group's matches in the 8 weeks up to then that the player
    // played, counted from when they joined, scaled down while there are few matches to judge it by. Each match is credited with the change since the player's last one.
    const groupKickoffs = matches.map(m => new Date(m.kickoff));
    const attendanceAt = (p, s, at) => {
        const joined = new Date(p.createdAt || 0);
        const from = new Date(+at - ATTENDANCE_WEEKS * 7 * 24 * 3600 * 1000);
        const inWindow = (k) => k > from && k <= at && k >= joined;
        const available = groupKickoffs.filter(inWindow).length;
        return attendanceScore(s.playedAt.filter(inWindow).length, available);
    };

    // Streaks: the group's matches in a row a player played (since joining), and matches without a loss.
    const streaksOf = (p, s) => {
        const mine = new Set(s.playedMatches);
        const joined = new Date(p.createdAt || 0);
        let attendance = 0, bestAttendance = 0, run = 0;
        for (const m of matches) {
            if (new Date(m.kickoff) < joined) continue;
            run = mine.has(String(m._id)) ? run + 1 : 0;
            bestAttendance = Math.max(bestAttendance, run);
        }
        attendance = run;
        let unbeaten = 0, bestUnbeaten = 0;
        for (const r of s.form) { unbeaten = r === 'L' ? 0 : unbeaten + 1; bestUnbeaten = Math.max(bestUnbeaten, unbeaten); }
        return { attendance, bestAttendance, unbeaten, bestUnbeaten };
    };

    const history = [];
    const ops = players.map(p => {
        const id = String(p._id);
        const s = get(id);
        const l = learned.get(id);
        const raterCount = l?.votes || 0;

        // Concern flag: "play again" answers from the player's last 10 matches.
        const lastTen = new Set(s.playedMatches.slice(-10));
        const recent = (l?.summaries || []).filter(x => lastTen.has(x.match));

        // Skills, attrs and the "enough raters" flag come from everything so far.
        const target = computeRatings({
            skills: skills.get(id), elo: s.elo, matches: s.stats.matches, raterCount, adjustment: p.adjustment
        });

        // The overall is replayed match by match: it starts where a new player starts, and each match adds
        // only its own effect (see matchEffect), limited per match and per week. Nothing held back by the
        // limit is carried into the next match.
        const selfSkills = p.selfRating?.toObject ? p.selfRating.toObject() : p.selfRating;
        const start = computeRatings({ skills: startSkills(selfSkills) }).overall;
        let runElo = ELO_START, runSkills = startSkills(selfSkills);
        const events = s.log.map((entry, i) => {
            const attendanceAfter = attendanceAt(p, s, entry.at);
            runElo += entry.resultDelta;
            const step = s.skillSteps.get(entry.match);
            if (step) runSkills = step.after;
            return {
                kind: 'match', at: entry.at, match: entry.match, week: weekOf(entry.at),
                effects: matchEffect({
                    resultDelta: entry.resultDelta,
                    matchesAfter: entry.matchesAfter,
                    skillsBefore: step?.before,
                    skillsAfter: step?.after,
                    attendanceBefore: i ? attendanceAt(p, s, s.log[i - 1].at) : 0,
                    attendanceAfter,
                    adjustment: p.adjustment
                }),
                // Where the skills, results and attendance point to after this match (see replayOverall's catch-up).
                aim: targetOverall({ skills: runSkills, elo: runElo, matches: entry.matchesAfter, attendance: attendanceAfter, adjustment: p.adjustment })
            };
        });
        const replay = replayOverall(start, events.map(e => ({ ...e, target: e.aim })));
        // Levels are automatic: nobody can hold a player at one, so the rating is always what the matches made it.
        const overall = clamp(Math.round(replay.overall), 1, 99);
        const latest = replay.lines[replay.lines.length - 1];
        if (overall !== p.overall) changes.push({ playerId: String(p._id), name: p.name, from: p.overall ?? null, to: overall, fromTier: tierOf(p.overall ?? overall), toTier: tierOf(overall) });
        // One line in the report for each match, with everything that moved the rating.
        for (const line of replay.lines) {
            const e = events[line.index];
            history.push({
                updateOne: {
                    filter: { player: p._id, match: e.match, kind: 'match' },
                    update: {
                        $set: {
                            from: Math.round(line.from), to: Math.round(line.to), limited: line.limited,
                            resultEffect: round2(line.effects.result), skillsEffect: round2(line.effects.skills),
                            attendanceEffect: round2(line.effects.attendance), adjustmentEffect: round2(line.effects.adjustment),
                            catchUpEffect: round2(line.effects.catchUp || 0),
                            // Teammates' part is only recorded when this match's answers were counted.
                            peer: s.skillSteps.get(e.match)?.peer ?? null
                        },
                        $setOnInsert: { at: new Date() }
                    },
                    upsert: true
                }
            });
        }

        return {
            updateOne: {
                filter: { _id: p._id },
                update: {
                    $set: {
                        elo: Math.round(s.elo * 10) / 10,
                        stats: s.stats,
                        form: s.form.slice(-5),
                        reliability: s.reliability,
                        streaks: streaksOf(p, s),
                        'peer.attrs': raterCount ? target.attrs : {},
                        'peer.raterCount': raterCount,
                        'peer.gkRaters': l?.gkN || 0,
                        // Teammates' plain average in goal, for the Keeper crest.
                        'peer.gkAverage': l?.gkN ? Math.round(l.gkSum / l.gkN) : null,
                        attrs: target.attrs,
                        overall,
                        // Levels can no longer be set by hand: a lock from before is cleared.
                        lockedLevel: null,
                        // Drives the private "you're on the up" cheer; there is no "going down".
                        rising: !!latest && Math.round(latest.to) > Math.round(latest.from),
                        provisional: target.provisional,
                        concernFlag: hasConcern(recent)
                    }
                }
            }
        };
    });

    if (dryRun) return changes;
    await Player.bulkWrite(ops);
    if (history.length) await RatingHistory.bulkWrite(history);
    // Levels are automatic now: drop the report lines left over from when the organizer could set one.
    await RatingHistory.deleteMany({ kind: 'level' });
    // Save each summary first, then erase the votes it came from.
    for (const { match, summaries, playerRatings, mvp, mvpTop } of toStore) {
        // Only the first to save counts, and only then are the votes erased.
        const saved = await Match.updateOne({ _id: match, ratingsSummarized: { $ne: true } }, { $set: { peerSummary: summaries, ratingsSummarized: true, mvpVotes: [], playerRatings, mvp, mvpTop } });
        if (saved.modifiedCount) await PeerRating.deleteMany({ match });
    }
    // New badges (and their notifications) follow from the new numbers.
    await refreshBadges().catch(err => console.error('Badges:', err.message));
    return changes;
};

/**
 * One recalculation at a time: two at once (the last voters submitting together, or several people opening
 * Home as a rating window closes) could read a match's votes after another had already erased them.
 */
let queue = Promise.resolve();
export const recomputeStandings = (options = {}) => {
    const run = queue.then(() => recompute(options));
    queue = run.catch(() => undefined);
    return run;
};

/** On start: if the rating rules changed since the numbers were stored, recalculate everyone once. */
export const applyNewRules = async () => {
    const settings = await Settings.findOne({ key: 'main' });
    if (!settings || settings.ratingRules >= RULES_VERSION) return false;
    await recomputeStandings();
    await Settings.updateOne({ key: 'main' }, { $set: { ratingRules: RULES_VERSION } });
    return true;
};

/**
 * Erases the stored votes of every finished rating round, keeping only the anonymous summaries.
 * Without `apply` nothing is written: it reports what would happen (`changed` should be 0).
 */
export const eraseVotes = async ({ apply = false } = {}) => {
    const done = await Match.find({ status: 'completed', ratingsFinalized: true }).select('_id').lean();
    const stored = { match: { $in: done.map(m => m._id) } };
    // (find rather than distinct: the database's strict API has no distinct command)
    const found = await PeerRating.find(stored).select('match').lean();
    const votes = found.length;
    const matches = new Set(found.map(r => String(r.match)));
    const changes = await recomputeStandings(apply ? { persistLegacy: true } : { dryRun: true });
    // Votes the organizer had ignored never counted, and go too.
    if (apply) await PeerRating.deleteMany(stored);
    return { applied: apply, votes, matches: matches.size, changed: changes.length };
};
