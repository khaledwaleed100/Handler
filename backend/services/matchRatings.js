/**
 * Match ratings and Player of the Match, from the anonymous summaries of the post-match votes.
 */

/** Fewer voters than this and a player gets no match rating: it could be read as one person's vote. */
export const MIN_AWARD_VOTES = 3;

/** [{ player, score }] for everyone rated by enough people; score is on the internal 1-99 scale. */
export const matchRatings = (summaries) => summaries
    .filter(x => x.votes >= MIN_AWARD_VOTES && Number.isFinite(x.score))
    .map(x => ({ player: x.player, score: Math.round(x.score * 10) / 10 }));

/** The top three player ids, best first: highest match rating, goals break ties. */
export const podium = (ratings, stats = []) => {
    const goals = (id) => stats.find(x => String(x.player) === String(id))?.goals || 0;
    return [...ratings]
        .sort((a, b) => b.score - a.score || goals(b.player) - goals(a.player))
        .slice(0, 3)
        .map(x => x.player);
};
