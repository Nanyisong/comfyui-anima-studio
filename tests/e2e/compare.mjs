// Compares two logs of walk.mjs entry by entry, without regard to the order of keys
import { readFileSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
const [a, b] = process.argv.slice(2).map((file) => JSON.parse(readFileSync(file, 'utf8')));
function walk(x, y, path, out) {
    if (isDeepStrictEqual(x, y)) return;
    if (x && y && typeof x === 'object' && typeof y === 'object') {
        for (const key of new Set([...Object.keys(x), ...Object.keys(y)])) walk(x[key], y[key], `${path}.${key}`, out);
    } else out.push(`${path}: ${JSON.stringify(x)?.slice(0, 90)} -> ${JSON.stringify(y)?.slice(0, 90)}`);
}
console.log('entries', a.length, b.length);
let shown = 0;
for (let i = 0; i < Math.max(a.length, b.length); i++) {
    const out = [];
    if (a[i]?.what !== b[i]?.what) out.push(`what: ${a[i]?.what} -> ${b[i]?.what}`);
    else walk(a[i].value, b[i].value, '', out);
    if (out.length) {
        console.log(`#${i} ${a[i]?.what}\n  ${out.slice(0, 6).join('\n  ')}`);
        if (++shown > 14) break;
    }
}
console.log(shown ? 'DIFFERENT' : 'SAME');
process.exitCode = shown ? 1 : 0;
