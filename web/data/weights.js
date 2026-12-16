// The weight of a part of a prompt, written the way ComfyUI reads it: (red fox:1.15).

export const STEP = 0.05;
const MAX = 3;
// Brackets without a number weigh this much in ComfyUI
const BARE = 1.1;

// A bracket behind a backslash is a letter of a tag, not a weight
const escaped = (text, at) => {
    let count = 0;
    while (text[at - 1 - count] === '\\') count++;
    return count % 2 === 1;
};

// The pairs of brackets of the text, the inner ones first
function groups(text) {
    const open = [];
    const found = [];
    for (let at = 0; at < text.length; at++) {
        if ((text[at] !== '(' && text[at] !== ')') || escaped(text, at)) continue;
        if (text[at] === '(') open.push(at);
        else if (open.length) found.push({ from: open.pop(), to: at + 1 });
    }
    return found;
}

function read(text, { from, to }) {
    const inside = text.slice(from + 1, to - 1);
    const number = inside.match(/:\s*(-?\d*\.?\d+)\s*$/);
    const body = number ? inside.slice(0, number.index) : inside;
    return { from, to, body, weight: number ? Number(number[1]) : BARE };
}

// What stands between two words of a prompt: commas, ends of lines and sentences, brackets and
// the marks of a template
const divides = (text, at) => (',\n{}|'.includes(text[at]))
    || (text[at] === '.' && (at + 1 === text.length || /\s/.test(text[at + 1])))
    || ('()'.includes(text[at]) && !escaped(text, at));

function trim(text, start, end) {
    while (start < end && /\s/.test(text[start])) start++;
    while (end > start && /\s/.test(text[end - 1])) end--;
    return [start, end];
}

// The group the choice stands for: the one around the cursor, or one whose whole text is chosen
function owner(text, start, end) {
    for (const group of groups(text)) {
        const found = read(text, group);
        if (start === end) {
            if (start > found.from && start < found.to) return found;
            continue;
        }
        const [first, last] = trim(text, found.from + 1, found.from + 1 + found.body.length);
        if ((start === found.from && end === found.to) || (start >= found.from && start <= first && end >= last && end < found.to)) return found;
    }
    return null;
}

// What to change for one step up or down: the range to replace, the new text of it and the
// choice afterwards; null when there is nothing to weigh
export function weigh(text, start, end, delta) {
    [start, end] = start === end ? [start, end] : trim(text, start, end);
    let found = owner(text, start, end);
    if (!found) {
        if (start === end) {
            while (start > 0 && !divides(text, start - 1)) start--;
            while (end < text.length && !divides(text, end)) end++;
            [start, end] = trim(text, start, end);
        }
        if (start === end) return null;
        found = { from: start, to: end, body: text.slice(start, end), weight: 1 };
    }
    const weight = Math.min(MAX, Math.max(0, Math.round((found.weight + delta) * 100) / 100));
    const plain = weight === 1;
    const insert = plain ? found.body : `(${found.body}:${weight.toFixed(2).replace(/0$/, '')})`;
    const first = found.from + (plain ? 0 : 1);
    return { from: found.from, to: found.to, insert, start: first, end: first + found.body.length };
}
