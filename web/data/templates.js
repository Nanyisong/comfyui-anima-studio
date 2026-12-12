// Templates in a prompt: {list name} stands for a random line of that list, {a|b|c} for one
// of the variants written in place. A line may hold templates of its own.

const INNERMOST = /\{([^{}]*)\}/;

export const listKey = (name) => name.trim().replace(/\s+/g, ' ').toLowerCase();

// Lines that can be picked; an empty one or a # comment cannot
export const linesOf = (text) => text.split('\n').map((line) => line.trim()).filter((line) => line && !line.startsWith('#'));

const byKey = (lists) => new Map(Object.entries(lists).map(([name, text]) => [listKey(name), linesOf(text)]));

// The same seed gives the same picks, so that a picture can be made again
function seeded(seed) {
    let state = (seed % 2 ** 32 ^ Math.floor(seed / 2 ** 32)) >>> 0;
    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let mixed = Math.imul(state ^ (state >>> 15), state | 1);
        mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
        return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
    };
}

// A function that fills the templates of the texts of one run
export function expander(lists, seed) {
    const known = byKey(lists);
    const random = seeded(seed);
    // A list named twice gives two different lines, until it runs out
    const taken = new Map();
    const pick = (options) => options[Math.floor(random() * options.length)];

    function choose(body, whole) {
        if (body.includes('|')) return pick(body.split('|')).trim();
        const key = listKey(body);
        const lines = known.get(key);
        // An unknown name stays as written
        if (!lines?.length) return whole;
        const used = taken.get(key) ?? new Set();
        taken.set(key, used);
        if (used.size === lines.length) used.clear();
        const line = pick(lines.filter((option) => !used.has(option)));
        used.add(line);
        return line;
    }

    return (text) => {
        let result = text;
        let from = 0;
        // The cap ends a list that names itself
        for (let step = 0; step < 200; step++) {
            const found = INNERMOST.exec(result.slice(from));
            if (!found) break;
            const at = from + found.index;
            const chosen = choose(found[1], found[0]);
            if (chosen === found[0]) {
                from = at + found[0].length;
                continue;
            }
            result = result.slice(0, at) + chosen + result.slice(at + found[0].length);
            from = 0;
        }
        return result;
    };
}

// Names the texts ask for that have no list, or only an empty one
export function missingLists(texts, lists) {
    const known = byKey(lists);
    const missing = new Set();
    const seen = new Set();
    const waiting = [...texts];
    while (waiting.length) {
        let text = waiting.pop();
        for (let found; (found = INNERMOST.exec(text));) {
            let [whole, body] = found;
            let from = found.index;
            const variants = body.includes('|');
            // {{naruto|bleach}} picks which list to draw from: each of them is asked for
            const names = variants && text[from - 1] === '{' && text[from + whole.length] === '}';
            if (names) {
                from--;
                whole = `{${whole}}`;
            }
            for (const name of names || !variants ? body.split('|') : []) {
                const key = listKey(name);
                if (!known.get(key)?.length) {
                    missing.add(key);
                } else if (!seen.has(key)) {
                    seen.add(key);
                    waiting.push(...known.get(key));
                }
            }
            const left = variants && !names ? body.replaceAll('|', ' ') : ' ';
            text = text.slice(0, from) + left + text.slice(from + whole.length);
        }
    }
    return [...missing];
}

// The settings of one run with the templates of every prompt filled in
export function expandSettings(settings, lists, seed) {
    const expand = expander(lists, seed);
    // The prompt goes first: what it gets does not depend on the other fields
    const filled = Object.fromEntries(['prompt', 'negative', 'detailStyle', 'detailPrompt', 'inpaintPrompt', 'upscalePrompt']
        .map((name) => [name, expand(settings[name] ?? '')]));
    const found = settings.detailFound && {
        ...settings.detailFound,
        spots: settings.detailFound.spots.map((spot) => ({ ...spot, prompt: expand(spot.prompt ?? '') })),
    };
    return { ...settings, ...filled, detailFound: found };
}

// The prompts as they were written, where filling them changed something
export function templateOf(written, filled) {
    const changed = Object.entries(written).filter(([name, text]) => text !== filled[name]);
    return changed.length ? Object.fromEntries(changed) : null;
}
