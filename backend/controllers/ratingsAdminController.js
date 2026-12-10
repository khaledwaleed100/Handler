import Match from '../models/Match.js';
import Player, { ATTRIBUTES } from '../models/Player.js';
import PeerRating from '../models/PeerRating.js';
import Settings from '../models/Settings.js';
import { httpError } from '../utils/httpError.js';
import * as v from '../utils/validate.js';
import { answerValue } from '../services/ratingService.js';
import { benchmarksView } from '../services/benchmarkService.js';
import { recomputeStandings } from '../services/standingsService.js';

/**
 * The organizer's view of the votes: who said what, by name (players are told he can see this),
 * which ones to ignore, and a recalculation that shows who would change before anything does.
 * Nothing is ever deleted: ignoring marks a vote, restoring clears the mark, and every
 * recalculation replays all stored votes, so any step can be undone.
 */

const word = (s) => (s <= 2 ? 'below' : s === 3 ? 'average' : 'above');
const person = (p) => (p ? { _id: String(p._id), name: p.name, avatarUrl: p.avatarUrl || null } : { _id: null, name: 'Former player', avatarUrl: null });
const vote = (r, me) => ({
    _id: String(r._id),
    // Bar votes: where each bar ended (levels) and where it started (from). Older votes: the three answers.
    ...(r.levels ? { levels: Object.fromEntries(ATTRIBUTES.filter(a => r.levels[a] != null).map(a => [a, r.levels[a]])), from: r.from ? Object.fromEntries(ATTRIBUTES.filter(a => r.from[a] != null).map(a => [a, r.from[a]])) : {} } : {}),
    scores: Object.fromEntries(ATTRIBUTES.filter(a => r.scores?.[a]).map(a => [a, word(r.scores[a])])),
    playAgain: r.playAgain !== false,
    ignored: r.ignored?.at ? { at: r.ignored.at, reason: r.ignored.reason || '' } : null,
    aboutMe: String(r.ratee) === me
});
const namesOf = async (ids) => new Map((await Player.find({ _id: { $in: [...new Set(ids.map(String))] } }).select('name avatarUrl').lean()).map(p => [String(p._id), p]));
/** Votes about these players changed: a recalculation is due, and it moves them to their new value. */
const markDirty = (rateeIds) => Settings.updateOne({ key: 'main' }, { $set: { ratingsDirty: true }, $addToSet: { ratingsTouched: { $each: rateeIds } } });

// @route GET /api/organizer/ratings  — the matches with votes, newest first
export const listMatches = async (req, res) => {
    // Built from the votes themselves, so every match that has any is listed.
    const counts = await PeerRating.aggregate([
        { $group: { _id: '$match', votes: { $sum: 1 }, raters: { $addToSet: '$rater' }, ignored: { $sum: { $cond: [{ $ifNull: ['$ignored.at', false] }, 1, 0] } } } }
    ]);
    const matches = await Match.find({ _id: { $in: counts.map(c => c._id) } }).sort({ kickoff: -1 }).limit(40).select('place kickoff ratingsFinalized').lean();
    const by = new Map(counts.map(c => [String(c._id), c]));
    const settings = await Settings.findOne({ key: 'main' }).select('ratingsDirty').lean();
    res.json({
        dirty: !!settings?.ratingsDirty,
        ignoredTotal: matches.reduce((n, m) => n + (by.get(String(m._id))?.ignored || 0), 0),
        matches: matches.map(m => ({
            _id: String(m._id), place: m.place, kickoff: m.kickoff, finalized: !!m.ratingsFinalized,
            raters: by.get(String(m._id))?.raters.length || 0,
            votes: by.get(String(m._id))?.votes || 0, ignored: by.get(String(m._id))?.ignored || 0
        }))
    });
};

// @route GET /api/organizer/ratings/matches/:id  — every voter's votes in one match
export const matchVotes = async (req, res) => {
    v.requireId(req.params.id, 'match');
    const match = await Match.findById(req.params.id).select('place kickoff ratingsFinalized').lean();
    if (!match) throw httpError(404, 'Match not found');
    const votes = await PeerRating.find({ match: match._id }).sort({ createdAt: 1 }).lean();
    const names = await namesOf(votes.flatMap(r => [r.rater, r.ratee]));
    const me = String(req.player?._id);
    const byRater = new Map();
    for (const r of votes) {
        const key = String(r.rater);
        if (!byRater.has(key)) byRater.set(key, { rater: person(names.get(key)), votes: [] });
        byRater.get(key).votes.push({ ...vote(r, me), ratee: person(names.get(String(r.ratee))) });
    }
    res.json({
        match: { _id: String(match._id), place: match.place, kickoff: match.kickoff, finalized: !!match.ratingsFinalized },
        raters: [...byRater.values()].sort((a, b) => a.rater.name.localeCompare(b.rater.name))
    });
};

// @route GET /api/organizer/players/:id/ratings  — what teammates said about one player, match by match
export const playerVotes = async (req, res) => {
    v.requireId(req.params.id, 'player');
    const player = await Player.findById(req.params.id).select('name avatarUrl').lean();
    if (!player) throw httpError(404, 'Player not found');
    const votes = await PeerRating.find({ ratee: player._id }).sort({ createdAt: -1 }).lean();
    const [names, matches] = await Promise.all([
        namesOf(votes.map(r => r.rater)),
        Match.find({ _id: { $in: votes.map(r => r.match) } }).select('place kickoff').lean()
    ]);
    const matchOf = new Map(matches.map(m => [String(m._id), m]));
    const me = String(req.player?._id);
    const groups = new Map();
    for (const r of votes) {
        const m = matchOf.get(String(r.match));
        if (!m) continue;
        if (!groups.has(String(m._id))) groups.set(String(m._id), { matchId: String(m._id), place: m.place, kickoff: m.kickoff, votes: [] });
        groups.get(String(m._id)).votes.push({ ...vote(r, me), rater: person(names.get(String(r.rater))) });
    }
    res.json({ player: person(player), matches: [...groups.values()].sort((a, b) => new Date(b.kickoff) - new Date(a.kickoff)) });
};

const meanOf = (r) => {
    const values = ATTRIBUTES.map(a => answerValue(r, a)).filter(x => x !== null);
    return values.length ? values.reduce((a, b) => a + b, 0) / values.length : null;
};

// @route GET /api/organizer/ratings/flags
// Votes worth a look: someone who keeps rating the same player far from what everyone else said about
// him in that match (too harsh, or too generous), and pairs who keep rating each other well above others.
export const flags = async (req, res) => {
    const finalized = await Match.find({ ratingsFinalized: true }).select('_id').lean();
    const votes = await PeerRating.find({ match: { $in: finalized.map(m => m._id) } }).select('match rater ratee scores levels ignored').lean();
    const about = new Map(); // match|ratee → [{ rater, mean }]
    for (const r of votes) {
        const mean = meanOf(r);
        if (mean === null) continue;
        const key = `${r.match}|${r.ratee}`;
        about.set(key, [...(about.get(key) || []), { rater: String(r.rater), mean }]);
    }
    const diffs = new Map(); // rater|ratee → [difference from the others, per match]
    for (const r of votes) {
        const mean = meanOf(r);
        const others = (about.get(`${r.match}|${r.ratee}`) || []).filter(o => o.rater !== String(r.rater));
        if (mean === null || others.length < 2) continue;
        const key = `${r.rater}|${r.ratee}`;
        diffs.set(key, [...(diffs.get(key) || []), mean - others.reduce((s, o) => s + o.mean, 0) / others.length]);
    }
    const avg = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const found = [];
    for (const [key, list] of diffs) {
        if (list.length < 3) continue;
        const a = avg(list);
        const same = list.filter(d => Math.sign(d) === Math.sign(a)).length / list.length;
        // Bars spread wider than the three old choices, so the same gap in points is a smaller difference.
        if (Math.abs(a) >= 8 && same >= 0.7) found.push({ key, type: a < 0 ? 'harsh' : 'generous', matches: list.length, diff: Math.round(a) });
    }
    // Two people who both rate the other well above everyone else, again and again.
    for (const f of found.filter(x => x.type === 'generous')) {
        const [rater, ratee] = f.key.split('|');
        const back = found.find(x => x.key === `${ratee}|${rater}` && x.type === 'generous');
        if (back && rater < ratee) found.push({ key: f.key, type: 'mutual', matches: Math.min(f.matches, back.matches), diff: Math.round((f.diff + back.diff) / 2) });
    }
    const names = await namesOf(found.flatMap(f => f.key.split('|')));
    const ignoredPairs = new Set(votes.filter(r => r.ignored?.at).map(r => `${r.rater}|${r.ratee}`));
    res.json(found.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 25).map(f => {
        const [rater, ratee] = f.key.split('|');
        return { type: f.type, rater: person(names.get(rater)), ratee: person(names.get(ratee)), matches: f.matches, diff: f.diff, ignored: ignoredPairs.has(f.key), aboutMe: ratee === String(req.player?._id) };
    }));
};

const ignoredMark = (req) => ({ by: req.user._id, at: new Date(), reason: v.str(req.body?.reason, { max: 200, field: 'Reason' }) || '' });

// @route PUT /api/organizer/ratings/:id/ignore  { ignored: boolean, reason? }
export const ignoreOne = async (req, res) => {
    v.requireId(req.params.id, 'vote');
    const ignored = v.bool(req.body?.ignored, 'Ignored');
    const update = ignored ? { $set: { ignored: ignoredMark(req) } } : { $unset: { ignored: '' } };
    const vote = await PeerRating.findOneAndUpdate({ _id: req.params.id }, update).select('ratee').lean();
    if (!vote) throw httpError(404, 'Vote not found');
    await markDirty([vote.ratee]);
    res.json({ ok: true, ignored });
};

// @route PUT /api/organizer/ratings/ignore  { rater, ratee, ignored, reason? }  — everything one voter said about one player
export const ignoreMany = async (req, res) => {
    v.requireId(req.body?.rater, 'rater');
    v.requireId(req.body?.ratee, 'player');
    const ignored = v.bool(req.body?.ignored, 'Ignored');
    const update = ignored ? { $set: { ignored: ignoredMark(req) } } : { $unset: { ignored: '' } };
    const done = await PeerRating.updateMany({ rater: req.body.rater, ratee: req.body.ratee }, update);
    if (done.matchedCount) await markDirty([req.body.ratee]);
    res.json({ ok: true, changed: done.matchedCount });
};

// @route GET /api/organizer/benchmarks  — the best player of each skill, as voters see him (the marker on the bars)
export const getBenchmarks = async (req, res) => res.json(await benchmarksView());

// @route PUT /api/organizer/benchmarks  { pace?: { player, value }, ... }  — set the marker for some skills
export const setBenchmarks = async (req, res) => {
    const set = {};
    for (const a of ATTRIBUTES) {
        const b = req.body?.[a];
        if (b === undefined) continue;
        v.requireId(b?.player, 'player');
        if (!await Player.exists({ _id: b.player })) throw httpError(404, 'Player not found');
        set[`benchmarks.${a}`] = { player: b.player, value: v.int(b.value, { min: 25, max: 95, field: `${a} value`, required: true }) };
    }
    if (!Object.keys(set).length) throw httpError(400, 'Nothing to set');
    await Settings.updateOne({ key: 'main' }, { $set: set }, { upsert: true });
    res.json(await benchmarksView());
};

// @route POST /api/organizer/recalculate  { dryRun?: boolean }
// With dryRun: who would change (before, after), nothing saved. Without: everyone is recalculated from
// the counted votes; the players whose votes were touched go straight to their new value.
export const recalculate = async (req, res) => {
    const dryRun = req.body?.dryRun === true;
    const settings = await Settings.findOne({ key: 'main' }).select('ratingsTouched').lean();
    // Only the players whose votes were touched go straight to their new value; everyone else stays as they are.
    const changes = await recomputeStandings({ dryRun, jump: new Set((settings?.ratingsTouched || []).map(String)) });
    if (!dryRun) await Settings.updateOne({ key: 'main' }, { $set: { ratingsDirty: false, ratingsTouched: [] } });
    res.json({ applied: !dryRun, changes });
};
