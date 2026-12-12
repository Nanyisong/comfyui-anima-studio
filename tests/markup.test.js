import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

test('gives every element of the page an id of its own', () => {
    const page = readFileSync(new URL('../web/index.html', import.meta.url), 'utf8');
    const ids = [...page.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(ids.filter((id, at) => ids.indexOf(id) !== at), []);
});
