/**
 * Match ratings and Player of the Match, from the anonymous summaries of the post-match votes.
 */

/** Fewer voters than this and a player gets no match rating: it could be read as one person's vote. */
export const MIN_AWARD_VOTES = 3;

/** [{ player, score }] for everyone rated by enough people; score is on the internal 1-99 scale. */
export const matchRatings = (summaries) => summaries
    .filter(x => x.votes >= MIN_AWARD_VOTES && Number.isFinite(x.score))
    .map(x => ({ player: x.player, score: Math.round(x.score * 10) / 10 }));

/** Rules 4: a match rating must beat this for an award, so nobody wins a night where no one stood out. */
export const AWARD_MIN_SCORE = 66;

/** The top three player ids, best first: highest match rating, goals break ties. `min`: the score to beat. */
export const podium = (ratings, stats = [], { min = -Infinity } = {}) => {
    const goals = (id) => stats.find(x => String(x.player) === String(id))?.goals || 0;
    return ratings.filter(x => x.score > min)
        .sort((a, b) => b.score - a.score || goals(b.player) - goals(a.player))
        .slice(0, 3)
        .map(x => x.player);
};
