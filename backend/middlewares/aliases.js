/**
 * Private nicknames: whatever the API sends to someone, players they have renamed appear under
 * that nickname, with the real name kept alongside (used when sharing with other people).
 */
const rename = (value, aliases) => {
    if (Array.isArray(value)) return value.map(v => rename(v, aliases));
    if (!value || typeof value !== 'object') return value;
    const out = Object.fromEntries(Object.entries(value).map(([k, v]) => [k, rename(v, aliases)]));
    const alias = typeof out._id === 'string' && typeof out.name === 'string' ? aliases.get(out._id) : undefined;
    return alias ? { ...out, name: alias, realName: out.name } : out;
};

export const applyAliases = (req, res, next) => {
    const send = res.json.bind(res);
    res.json = (body) => {
        const aliases = req.user?.aliases;
        if (!aliases?.size) return send(body);
        // Plain JSON first, so dates and database ids are already text.
        return send(rename(JSON.parse(JSON.stringify(body ?? null)), aliases));
    };
    next();
};
