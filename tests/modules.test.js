// A page loads nothing if one of its modules asks another for what it does not give,
// and the other tests import only what they try.
import './browser.js';
import { test } from 'node:test';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const web = fileURLToPath(new URL('../web', import.meta.url));
const modules = readdirSync(web, { recursive: true })
    .filter((file) => file.endsWith('.js') && file !== 'app.js')
    .map((file) => relative(web, join(web, file)).replaceAll('\\', '/'));

for (const file of modules) {
    test(`loads ${file}`, () => import(`../web/${file}`));
}
