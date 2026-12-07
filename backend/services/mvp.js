/**
 * Player of the Match votes, most first. Ties go to whoever scored more.
 * Returns [{ player, votes }]; only players with at least one vote.
 */
export const mvpRanking = (match, size = 3) => {
    const votes = new Map();
    for (const v of match.mvpVotes || []) votes.set(String(v.for), (votes.get(String(v.for)) || 0) + 1);
    const goals = (id) => (match.stats || []).find(s => String(s.player) === id)?.goals || 0;
    return [...votes.entries()]
        .sort((a, b) => b[1] - a[1] || goals(b[0]) - goals(a[0]))
        .slice(0, size)
        .map(([player, n]) => ({ player, votes: n }));
};
