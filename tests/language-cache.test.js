import './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setup } from '../web/i18n/index.js';

// ComfyUI lets a browser keep .json files, and an update would show keys in place of new texts
test('the texts are asked for anew, not taken from what the browser kept', async () => {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { languages: ['ru'] } });
    document.documentElement = {};
    const asked = [];
    globalThis.fetch = async (url, options) => {
        if (url.endsWith('.json')) asked.push([url.split('/').pop(), options?.cache]);
        return { ok: false, json: async () => ({ _name: 'x' }) };
    };
    await setup();
    assert.deepEqual(asked, [['ru.json', 'no-cache'], ['en.json', 'no-cache']]);
});
