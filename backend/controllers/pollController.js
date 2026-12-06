import Poll from '../models/Poll.js';
import Match from '../models/Match.js';
import Player from '../models/Player.js';
import { closeVote, inHistory, liveAwards, periodOf, reasonsFor, shownNow, SHOWN_FOR } from '../services/awardsService.js';
import { httpError } from '../utils/httpError.js';
import { isId } from '../utils/validate.js';
import { isOrganizer } from '../middlewares/authMiddleware.js';
import { notifyEveryone, notifyPlayers } from '../services/pushService.js';
import {
    POLL_CONFIG, getPendingMatches, getPendingMatchCount, rankCandidates, pickWinners, picksFor, playedCounts, serializePoll, voterStanding
} from '../services/pollService.js';

const CANDIDATE_FIELDS = 'name position avatarUrl overall';
const FORCE_MIN_MATCHES = 1;

/** Matches played by each player in the matches a poll covers. */
const countsFor = async (poll) => playedCounts(await Match.find({ _id: { $in: poll.matchesIncluded } }).select('teamA teamB attendance').lean());

/**
 * For the organizer: who voted and who could vote but hasn't, by name. Never who they voted for.
 */
const turnout = async (poll, counts) => {
    const voted = new Set(poll.votes.map(v => String(v.userId)));
    const players = await Player.find().select('name user').lean();
    const row = (p) => ({ playerId: String(p._id), name: p.name });
    return {
        voted: players.filter(p => voted.has(String(p.user))).map(row),
        notVoted: players.filter(p => !voted.has(String(p.user)) && voterStanding(poll.type, counts, p._id).canVote).map(row)
    };
};

/** The dates an award covers, and for the organizer, why each player made a team. */
const extras = async (poll, req) => ({
    period: periodOf(poll.week),
    opensAt: poll.isActive || poll.closesAt ? poll.createdAt : null,
    ...(poll.auto && isOrganizer(req) ? { why: await reasonsFor(poll) } : {})
});

const serialize = async (poll, req) => {
    if (poll.auto) return { ...serializePoll(poll, req.user._id, isOrganizer(req)), ...(await extras(poll, req)) };
    const counts = await countsFor(poll);
    const out = { ...serializePoll(poll, req.user._id, isOrganizer(req), req.player ? voterStanding(poll.type, counts, req.player._id) : null), ...(await extras(poll, req)) };
    return isOrganizer(req) ? { ...out, turnout: await turnout(poll, counts) } : out;
};

const loadSerialized = async (pollId, req) => serialize(await Poll.findById(pollId).populate('candidates', CANDIDATE_FIELDS), req);

// @route GET /api/polls/status  — drives the organizer's "Start poll" button
export const getPollStatus = async (req, res) => {
    const organizer = isOrganizer(req);
    const status = { canManage: organizer };
    for (const [type, cfg] of Object.entries(POLL_CONFIG)) {
        const [pending, active] = await Promise.all([
            getPendingMatchCount(type),
            Poll.findOne({ type, isActive: true }).select('_id')
        ]);
        status[type] = {
            required: cfg.matchesRequired,
            completed: Math.min(pending, cfg.matchesRequired),
            pending,
            canGenerate: organizer && pending >= cfg.matchesRequired && !active,
            canForce: organizer && pending >= FORCE_MIN_MATCHES && pending < cfg.matchesRequired && !active,
            activePollId: active ? String(active._id) : null
        };
    }
    res.json(status);
};

// @route POST /api/polls/generate  (organizer)  { type, force? }
export const generatePoll = async (req, res) => {
    const type = req.body?.type || 'weekly';
    if (!POLL_CONFIG[type]) throw httpError(400, type === 'team' ? 'Team of the Week is picked by the app' : 'Invalid poll type');
    const cfg = POLL_CONFIG[type];
    const minMatches = req.body?.force === true ? FORCE_MIN_MATCHES : cfg.matchesRequired;

    if (await Poll.exists({ type, isActive: true })) {
        throw httpError(409, `A ${type} poll is already open. Close it before starting a new one.`);
    }

    const matches = await getPendingMatches(type);
    if (matches.length < minMatches) {
        throw httpError(400, `Need ${minMatches} completed match${minMatches > 1 ? 'es' : ''} for this poll. You have ${matches.length}.`);
    }

    const ranked = rankCandidates(matches, cfg.candidateLimit);
    // A vote needs more candidates than places to win.
    if (ranked.length <= cfg.picks) throw httpError(400, 'Not enough players to build a poll.');

    const poll = await Poll.create({
        createdBy: req.user._id,
        title: cfg.title,
        type,
        closesAt: new Date(Date.now() + SHOWN_FOR),
        candidates: ranked.map(r => r.playerId),
        candidateStats: ranked,
        matchesIncluded: matches.map(m => m._id)
    });

    notifyEveryone({
        title: `${cfg.title} 🏆`,
        body: 'The vote is open for 24 hours.',
        url: '/vote'
    }, req.user._id).catch(() => {});
    res.status(201).json(await loadSerialized(poll._id, req));
};

// @route GET /api/polls  — open polls plus recently closed ones
export const getPolls = async (req, res) => {
    // Open votes and results from the last 24 hours; older ones are in History.
    const polls = await Poll.find(shownNow())
        .populate('candidates', CANDIDATE_FIELDS)
        .sort({ isActive: -1, closedAt: -1, createdAt: -1 })
        .limit(20);

    res.set('Cache-Control', 'no-cache');
    res.json(await Promise.all(polls.map(p => serialize(p, req))));
};

const HISTORY_PAGE = 10;

// @route GET /api/polls/history?page=1  — finished votes and teams older than a day, newest first
export const getHistory = async (req, res) => {
    const filter = inHistory();
    const pages = Math.max(1, Math.ceil((await Poll.countDocuments(filter)) / HISTORY_PAGE));
    const page = Math.min(pages, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
    const polls = await Poll.find(filter).populate('candidates', CANDIDATE_FIELDS)
        .sort({ closedAt: -1, _id: -1 }).skip((page - 1) * HISTORY_PAGE).limit(HISTORY_PAGE);
    res.json({ items: await Promise.all(polls.map(async p => ({ ...serializePoll(p, req.user._id, isOrganizer(req)), ...(await extras(p, req)) }))), page, pages });
};

// @route GET /api/polls/live  — this week's and this month's teams so far
export const getLive = async (req, res) => {
    res.json(await liveAwards());
};

// @route POST /api/polls/:id/vote  { playerId } or { playerIds: [...] }
// One ballot per user, enforced atomically. Team of the Week ballots hold up to 5 players.
export const voteOnPoll = async (req, res) => {
    const raw = Array.isArray(req.body?.playerIds) ? req.body.playerIds : [req.body?.playerId];
    if (!isId(req.params.id) || !raw.length || raw.length > 20 || !raw.every(isId)) throw httpError(400, 'Invalid poll or player');
    const playerIds = [...new Set(raw.map(String))];

    const poll = await Poll.findById(req.params.id).select('type auto matchesIncluded');
    if (!poll) throw httpError(404, 'Poll not found');
    if (poll.auto) throw httpError(400, 'Team of the Week is picked by the app, not voted');
    if (!req.player) throw httpError(403, 'Only players can vote');
    const voter = voterStanding(poll.type, await countsFor(poll), req.player._id);
    if (!voter.canVote) throw httpError(403, `Only players who played at least ${voter.needed} of these matches can vote (you played ${voter.played})`);
    const picks = picksFor(poll.type);
    if (playerIds.length > picks) {
        throw httpError(400, picks > 1 ? `Pick up to ${picks} players` : 'Pick one player');
    }

    const updated = await Poll.findOneAndUpdate(
        { _id: req.params.id, isActive: true, candidates: { $all: playerIds }, 'votes.userId': { $ne: req.user._id } },
        { $push: { votes: { $each: playerIds.map(playerId => ({ userId: req.user._id, playerId, weight: voter.weight })) } } },
        { returnDocument: 'after' }
    );

    if (!updated) {
        const current = await Poll.findById(req.params.id);
        if (!current) throw httpError(404, 'Poll not found');
        if (!current.isActive) throw httpError(400, 'This poll is closed');
        if (current.votes.some(vote => String(vote.userId) === String(req.user._id))) {
            throw httpError(409, 'You have already voted in this poll');
        }
        throw httpError(400, 'That player is not a candidate in this poll');
    }
    res.json(await loadSerialized(updated._id, req));
};

// @route POST /api/polls/:id/close  (organizer)
export const closePoll = async (req, res) => {
    if (!isId(req.params.id)) throw httpError(400, 'Invalid poll');
    const poll = await Poll.findById(req.params.id);
    if (!poll) throw httpError(404, 'Poll not found');
    if (!poll.isActive) throw httpError(400, 'Poll is already closed');
    if (poll.auto) throw httpError(400, 'Team of the Week is picked by the app');

    await closeVote(poll);
    res.json(await loadSerialized(poll._id, req));
};
