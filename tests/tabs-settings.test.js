import test from 'node:test';
import assert from 'node:assert/strict';

import './browser.js';
import { Settings } from '../web/core/settings.js';
import { merged } from '../web/data/merge.js';

// Two tabs opened over the same storage, each with its own page
function twoTabs() {
    localStorage.clear();
    sessionStorage.clear();
    new Settings().store();
    return [new Settings(), new Settings()];
}
const stored = () => JSON.parse(localStorage.getItem('anima_studio'));

test('a tab does not write over what another one has changed', () => {
    const [first, second] = twoTabs();
    first.values.prompt = 'of the first';
    first.store();
    second.values.negative = 'of the second';
    second.store();
    first.store();
    assert.equal(stored().prompt, 'of the first');
    assert.equal(stored().negative, 'of the second');
});

test('of a setting changed in both the last written stays', () => {
    const [first, second] = twoTabs();
    first.values.prompt = 'one';
    first.store();
    second.values.prompt = 'two';
    second.store();
    first.store();
    assert.equal(stored().prompt, 'two');
});

test('the parts of the lab are told apart, a list is one thing', () => {
    const [first, second] = twoTabs();
    first.values.lab.own = { amber: { before: 'a' } };
    first.values.loras.push({ name: 'amber' });
    first.store();
    second.values.lab.weights = '0.6';
    second.values.lab.own = { basalt: { before: 'b' } };
    second.store();
    assert.deepEqual(stored().lab.own, { amber: { before: 'a' }, basalt: { before: 'b' } });
    assert.equal(stored().lab.weights, '0.6');
    assert.deepEqual(stored().loras, [{ name: 'amber' }]);
});

test('what one tab removes does not come back from another', () => {
    const base = { widths: { form: 500, bar: 200 } };
    const reset = { widths: { bar: 200 } };
    assert.deepEqual(merged(base, reset, base), reset);
    // The other tab still has the width and changes a different one
    assert.deepEqual(merged(base, { widths: { form: 500, bar: 180 } }, reset), { widths: { bar: 180 } });
});

test('a reload keeps the page of the tab', () => {
    const [first, second] = twoTabs();
    first.values.tab = 'inpaint';
    first.store();
    // The session of the first tab: the second one has not switched since
    const own = sessionStorage.getItem('anima_studio_tab');
    second.values.tab = 'caption';
    second.store();
    sessionStorage.setItem('anima_studio_tab', own);
    assert.equal(new Settings().values.tab, 'inpaint');
});
