/**
 * Each side gets a name from its own players: the animal of its most common crest and an
 * adjective for its strongest skill on average ("Swift Sharks", "Iron Rhinos"). The same
 * players always get the same name. Only the two words are sent, never a number.
 *
 * The app's copy (frontend core/team-names.ts) works the same way for the organizer's draft.
 */
import { styleOf } from './ratingService.js';

const OUTFIELD = ['pace', 'attack', 'passing', 'defence', 'physical'];
const STYLE_ORDER = ['rocket', 'finisher', 'playmaker', 'wall', 'engine', 'keeper', 'falcon', 'panther', 'wolf', 'tiger', 'owl', 'bear', 'lion', 'greyhound', 'buffalo', 'shark', 'orca'];
const SKILL_OF_STYLE = { rocket: 'pace', finisher: 'attack', playmaker: 'passing', wall: 'defence', engine: 'physical', keeper: 'goalkeeping', falcon: 'pace', panther: 'pace', wolf: 'attack', tiger: 'attack', owl: 'passing', bear: 'defence', lion: 'physical', greyhound: 'pace', buffalo: 'pace', shark: 'attack', orca: 'passing' };

/** Skills from strongest to weakest, on the team's average. */
const skillsByStrength = (members) => OUTFIELD
    .map(skill => ({ skill, avg: members.reduce((s, m) => s + (m.attrs?.[skill] ?? 60), 0) / (members.length || 1) }))
    .sort((a, b) => b.avg - a.avg || OUTFIELD.indexOf(a.skill) - OUTFIELD.indexOf(b.skill))
    .map(x => x.skill);

/** Crests from most to least common; a tie goes to the crest of the team's stronger skill. */
const stylesByCount = (members, skills) => {
    const counts = new Map();
    for (const m of members) counts.set(m.style, (counts.get(m.style) || 0) + 1);
    const rank = (s) => { const i = skills.indexOf(SKILL_OF_STYLE[s]); return i < 0 ? 99 : i; };
    return [...counts.keys()].sort((a, b) => counts.get(b) - counts.get(a) || rank(a) - rank(b) || STYLE_ORDER.indexOf(a) - STYLE_ORDER.indexOf(b));
};

/** members: [{ style, attrs }] for each side. Returns { a: { animal, trait }, b: { animal, trait } } or null. */
export const nameTeams = (teamA, teamB) => {
    if (!teamA.length || !teamB.length) return null;
    const side = (members) => {
        const skills = skillsByStrength(members);
        return { skills, styles: stylesByCount(members, skills) };
    };
    const a = side(teamA);
    const b = side(teamB);
    const nameA = { animal: a.styles[0], trait: a.skills[0] };
    const nameB = { animal: b.styles[0], trait: b.skills[0] };
    // Never two teams with the same name: the second side takes its next-strongest skill.
    if (nameA.animal === nameB.animal && nameA.trait === nameB.trait) nameB.trait = b.skills[1];
    return { a: nameA, b: nameB };
};

/** From Player documents. */
export const teamNamesFor = (match, playersById) => {
    const members = (ids) => ids.map(id => playersById.get(String(id))).filter(Boolean)
        .map(p => ({ style: styleOf(p.attrs, p.position, p.peer), attrs: p.attrs }));
    return nameTeams(members(match.teamA || []), members(match.teamB || []));
};
