// Several tabs of the studio share what is stored. A tab writes only what it has changed
// itself and leaves the rest as another one has left it; the same setting changed in two
// of them keeps the value written last.

// Whose entries are told apart; anything else is one thing, such as a list or a result
const BY_PARTS = new Set(['', 'lab', 'lab.own', 'full', 'turboPresets', 'widths', 'shown', 'checkPrompts']);

const plain = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (one, other) => JSON.stringify(one) === JSON.stringify(other);

// `base` is what this tab had when it last wrote, `mine` what it has now, `theirs` what
// is stored. Returns what to store
export function merged(base, mine, theirs, path = '') {
    const result = {};
    for (const key of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
        const at = path ? `${path}.${key}` : key;
        const known = plain(base) && Object.hasOwn(base, key);
        const untouched = known && same(base[key], mine[key]);
        if (!Object.hasOwn(mine, key)) {
            // Removed here, or added by another tab
            if (!known) result[key] = theirs[key];
        } else if (!Object.hasOwn(theirs, key)) {
            // Not stored yet, or removed by another tab
            if (!(path && untouched)) result[key] = mine[key];
        } else if (BY_PARTS.has(at) && plain(mine[key]) && plain(theirs[key])) {
            result[key] = merged(known ? base[key] : undefined, mine[key], theirs[key], at);
        } else {
            result[key] = untouched ? theirs[key] : mine[key];
        }
    }
    return result;
}
