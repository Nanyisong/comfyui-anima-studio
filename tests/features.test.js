import { test } from 'node:test';
import assert from 'node:assert/strict';

import { BLOCKS, FEATURES, PAGES, cleanOff, isOff, pageIfOff, silence } from '../web/data/features.js';

test('keeps only the known switches, each once', () => {
    assert.deepEqual(cleanOff(['lists', 'nonsense', 'lists', 'gridBlock']), ['lists', 'gridBlock']);
    assert.deepEqual(cleanOff(undefined), []);
    assert.deepEqual(cleanOff('lists'), []);
});

test('the generation page cannot be switched off', () => {
    assert.ok(!FEATURES.includes('generate'));
    assert.deepEqual(cleanOff(['generate']), []);
    assert.equal(pageIfOff({ off: [] }, 'generate'), 'generate');
});

test('a page that is off sends to the generation', () => {
    const values = { off: ['upscale'] };
    assert.equal(pageIfOff(values, 'upscale'), 'generate');
    assert.equal(pageIfOff(values, 'detail'), 'detail');
    assert.equal(pageIfOff(values, 'settings'), 'settings');
    assert.ok(isOff(values, 'upscale'));
});

test('a block that is off does not work whatever its switch says', () => {
    const values = { off: ['controlBlock', 'gridBlock'], controlOn: true, gridOn: true, turbo: true, lorasOn: true };
    silence(values);
    assert.deepEqual([values.controlOn, values.gridOn, values.turbo, values.lorasOn], [false, false, true, true]);
});

test('every block and page has its name in the texts', async () => {
    const { readFileSync } = await import('node:fs');
    const en = JSON.parse(readFileSync(new URL('../web/i18n/en.json', import.meta.url), 'utf-8'));
    for (const id of [...PAGES, ...Object.keys(BLOCKS)]) assert.ok(en[`feature.${id}`], id);
});
