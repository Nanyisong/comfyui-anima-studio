import { test } from 'node:test';
import assert from 'node:assert/strict';
import './language.js';
import { stateOf } from '../web/blocks/components.js';

const encoder = { id: 'encoder', role: 'encoder', required: true, present: false };

test('a file that is there is found, a missing one is asked for', () => {
    assert.equal(stateOf({ ...encoder, present: true }, undefined).state, 'present');
    assert.equal(stateOf(encoder, undefined).state, 'missing');
    assert.equal(stateOf({ ...encoder, required: false }, undefined).state, 'missing');
});

test('a file the settings name stands in for the one of the list', () => {
    assert.equal(stateOf(encoder, undefined, true).state, 'present');
    assert.equal(stateOf(encoder, { state: 'error', error: 'server.failed', errorParams: { problem: 'x' } }, true).state, 'present');
});

test('a download shows its progress or its error', () => {
    assert.match(stateOf(encoder, { state: 'loading', done: 50, total: 200 }).text, /25/);
    assert.equal(stateOf(encoder, { state: 'error', error: 'server.badSize', errorParams: {} }).state, 'error');
});
