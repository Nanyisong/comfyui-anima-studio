import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { newId } from '../web/core/id.js';

test('ids are UUIDs of version 4 and do not repeat', () => {
    const ids = Array.from({ length: 100 }, newId);
    for (const id of ids) assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(new Set(ids).size, ids.length);
});

// Node has it, a browser on a plain HTTP address of the network does not
test('the page does not call crypto.randomUUID', () => {
    const web = new URL('../web/', import.meta.url);
    const calling = readdirSync(web, { recursive: true })
        .filter((file) => file.endsWith('.js') && readFileSync(new URL(file.replaceAll('\\', '/'), web), 'utf8').includes('crypto.randomUUID('));
    assert.deepEqual(calling, []);
});
