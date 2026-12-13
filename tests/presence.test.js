import './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { presence } from '../web/comfy/presence.js';

// A page over plain HTTP has no locks
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {} });

test('without locks the open tabs answer for themselves, and a closed one does not', async () => {
    const mine = presence('me');
    presence('other');
    const open = await mine();
    assert.deepEqual([open('other'), open('closed')], [true, false]);
});
