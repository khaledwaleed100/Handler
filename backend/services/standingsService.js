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
import { matchRatings, podium } from './matchRatings.js';
import {
    ATTENDANCE_WEEKS, ELO_START, LEVEL_OVERALL, RESULTS_SHARE, RULES_VERSION, computeRatings, eloDeltas, hasConcern, summarizeVotes,
    applySummary, levelOf, levelOfTier, tierOf, nextOverall, raterBiases, raterWeights, startSkills, styleOf, weekOf
} from './ratingService.js';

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
    playedAt: []
});

/** Identifies "the latest match a player has played": the rating may take one step per value. */
export const anchorKey = (playedMatches) => (playedMatches.length ? `${playedMatches.length}:${playedMatches[playedMatches.length - 1]}` : null);

/**
 * Safe to call any number of times: a player's rating moves at most MAX_STEP_PER_MATCH from
 * where it was when their latest match was first counted.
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
export const recomputeStandings = async ({ dryRun = false, persistLegacy = false } = {}) => {
    const players = await Player.find();
    if (players.length === 0) return [];
    const changes = [];

    const state = new Map(players.map(p => [String(p._id), emptyState()]));
    const get = (id) => state.get(String(id));

    const matches = await Match.find({ status: 'completed' }).sort({ kickoff: 1 }).select('+peerSummary').lean();

    for (const m of matches) {
        const teamA = m.teamA.map(String).filter(id => state.has(id));
        const teamB = m.teamB.map(String).filter(id => state.has(id));
        const scoreA = m.score?.a ?? 0;
        const scoreB = m.score?.b ?? 0;

        const deltas = eloDeltas({
            teamA, teamB, scoreA, scoreB,
            eloOf: id => get(id).elo,
            matchesOf: id => get(id).stats.matches
        });
        for (const [id, d] of deltas) {
            const s = get(id);
            s.elo += d;
            // What this result alone was worth in rating points (results count for up to RESULTS_SHARE).
            s.lastResultEffect = Math.round((d / 8) * RESULTS_SHARE * Math.min(1, (s.stats.matches + 1) / 5) * 10) / 10;
        }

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
            }
        }

        for (const st of m.stats || []) {
            const s = get(st.player);
            if (!s) continue;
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
    const oldIds = new Set(unsummarized.filter(m => m.voteRules !== 2).map(m => String(m._id)));
    const oldVotes = votes.filter(r => oldIds.has(String(r.match)));
    const oldRules = { weightOf: raterWeights(oldVotes), biasOf: raterBiases(oldVotes), legacy: true };

    const skills = new Map(players.map(p => [String(p._id), startSkills(p.selfRating?.toObject ? p.selfRating.toObject() : p.selfRating)]));
    const learned = new Map(); // player → { votes, gkSum, gkN, lastMatch, before, after, last, summaries }
    const toStore = [];
    for (const m of finalized) {
        let summaries = m.peerSummary || [];
        if (!m.ratingsSummarized) {
            const received = byMatch.get(String(m._id)) || new Map();
            const own = [...received.values()].flat();
            const rules = m.voteRules === 2 ? { weightOf: raterWeights(own), biasOf: raterBiases(own) } : oldRules;
            summaries = [...received].filter(([ratee]) => skills.has(ratee))
                .map(([ratee, answers]) => ({ player: ratee, ...summarizeVotes(skills.get(ratee), answers, rules) }));
            const ratings = matchRatings(summaries);
            // Under the current rules the ratings decide Player of the Match; old matches keep their winner.
            if (m.voteRules === 2) {
                m.mvpTop = podium(ratings, m.stats);
                m.mvp = m.mvpTop[0] ?? null;
            } else {
                m.mvpTop = m.mvpTop?.length ? m.mvpTop : legacyPodium(m);
            }
            if (m.voteRules === 2 || persistLegacy) toStore.push({ match: m._id, summaries, playerRatings: ratings, mvp: m.mvp, mvpTop: m.mvpTop });
        }
        if (m.mvp && get(m.mvp)) get(m.mvp).stats.mvp += 1;
        for (const summary of summaries) {
            const ratee = String(summary.player);
            if (!skills.has(ratee)) continue;
            const l = learned.get(ratee) || { votes: 0, gkSum: 0, gkN: 0, summaries: [] };
            const before = skills.get(ratee);
            const after = applySummary(before, summary);
            skills.set(ratee, after);
            l.votes += summary.votes;
            l.gkSum += summary.gkSum;
            l.gkN += summary.gkN;
            l.summaries.push({ match: String(m._id), votes: summary.votes, noPlayAgain: summary.noPlayAgain });
            Object.assign(l, { lastMatch: String(m._id), before, after, last: summary });
            learned.set(ratee, l);
        }
    }

    // Attendance: the share of the group's matches a player played in the weeks before the group's
    // latest match (so a break in the season costs nobody anything), counted from when they joined.
    const lastKickoff = matches.length ? new Date(matches[matches.length - 1].kickoff) : new Date();
    const windowStart = new Date(+lastKickoff - ATTENDANCE_WEEKS * 7 * 24 * 3600 * 1000);
    const groupMatches = matches.filter(m => new Date(m.kickoff) > windowStart).map(m => new Date(m.kickoff));
    const attendanceOf = (p, s) => {
        const joined = new Date(p.createdAt || 0);
        const available = groupMatches.filter(k => k >= joined).length;
        const played = s.playedAt.filter(k => k > windowStart && k >= joined).length;
        return available ? played / available : 0;
    };
    const rounded = (x) => Object.fromEntries(Object.entries(x).map(([k, v]) => [k, Math.round(v)]));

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

        const target = computeRatings({
            skills: skills.get(id), elo: s.elo, matches: s.stats.matches, attendance: attendanceOf(p, s), raterCount, adjustment: p.adjustment
        });

        // New players (no matches yet) jump straight to their target. Everyone else takes one
        // step per match, measured from where they stood when that match was first counted, and
        // can't fall more than one step in a week however many matches they played.
        const key = anchorKey(s.playedMatches);
        const week = key ? weekOf(s.playedAt[s.playedAt.length - 1]) : null;
        const saved = p.ratingAnchor?.key ? p.ratingAnchor : null;
        const anchor = !key ? null : saved?.key === key ? saved : {
            key,
            base: p.overall ?? target.overall,
            week,
            weekBase: saved?.week === week ? saved.weekBase ?? saved.base : p.overall ?? target.overall,
            peer: p.peer?.attrs?.toObject ? p.peer.attrs.toObject() : { ...(p.peer?.attrs || {}) }
        };
        let overall = anchor ? nextOverall(anchor.base, anchor.weekBase ?? anchor.base, target.overall) : target.overall;
        if (p.lockedLevel) overall = LEVEL_OVERALL[p.lockedLevel];
        if (overall !== p.overall) changes.push({ playerId: String(p._id), name: p.name, from: p.overall ?? null, to: overall, fromTier: tierOf(p.overall ?? overall), toTier: tierOf(overall) });
        const year = new Date().getUTCFullYear();
        // Best tier this year (older records only have a level: they count from its first step).
        const tierNow = tierOf(overall);
        const before = p.bestLevel?.year === year ? Math.max(p.bestLevel.tier || 0, p.bestLevel.level ? (p.bestLevel.level - 1) * 3 + 1 : 0) : 0;
        const bestTier = Math.max(before, tierNow);
        const bestLevel = { year, level: Math.max(levelOfTier(bestTier), levelOf(overall)), tier: bestTier };

        // A locked player's rating isn't moved by matches, so their past lines stay as they were.
        if (anchor && !p.lockedLevel) {
            const match = s.playedMatches[s.playedMatches.length - 1];
            history.push({
                updateOne: {
                    filter: { player: p._id, match, kind: 'match' },
                    update: {
                        // Teammates' part is only recorded when this match's answers were counted.
                        $set: { to: overall, style: styleOf(target.attrs, p.position, { gkRaters: l?.gkN || 0, gkAverage: l?.gkN ? l.gkSum / l.gkN : null }), resultEffect: s.lastResultEffect || 0, peer: l?.lastMatch === match ? { before: rounded(l.before), after: rounded(l.after), raters: l.last.votes, softened: l.last.softened, score: l.last.score } : null },
                        // Where the match started is written once and never rewritten.
                        $setOnInsert: { from: anchor.base, at: new Date() }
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
                        ratingAnchor: anchor || { key: null, base: overall, peer: {} },
                        // Drives the private "you're on the up" cheer; there is no "going down".
                        rising: !!anchor && overall > anchor.base,
                        bestLevel,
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
    // Save each summary first, then erase the votes it came from.
    for (const { match, summaries, playerRatings, mvp, mvpTop } of toStore) {
        await Match.updateOne({ _id: match }, { $set: { peerSummary: summaries, ratingsSummarized: true, mvpVotes: [], playerRatings, mvp, mvpTop } });
        await PeerRating.deleteMany({ match });
    }
    // New badges (and their notifications) follow from the new numbers.
    await refreshBadges().catch(err => console.error('Badges:', err.message));
    return changes;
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
