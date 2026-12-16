import assert from 'node:assert/strict';
import { test } from 'node:test';

import { weigh } from '../web/data/weights.js';

// The choice is written between [ ], a lone cursor as |
function press(marked, delta = 0.05) {
    const cursor = marked.indexOf('^');
    const start = cursor < 0 ? marked.indexOf('[') : cursor;
    const end = cursor < 0 ? marked.indexOf(']') - 1 : cursor;
    const text = marked.replace(/[[\]^]/g, '');
    const edit = weigh(text, start, end, delta);
    if (!edit) return null;
    const next = text.slice(0, edit.from) + edit.insert + text.slice(edit.to);
    return `${next.slice(0, edit.start)}[${next.slice(edit.start, edit.end)}]${next.slice(edit.end)}`;
}

test('a choice is put in brackets with its weight', () => {
    assert.equal(press('a [red fox], forest'), 'a ([red fox]:1.05), forest');
    assert.equal(press('a [red fox], forest', -0.05), 'a ([red fox]:0.95), forest');
    assert.equal(press('a,[ fox ], b'), 'a, ([fox]:1.05) , b');
});

test('a cursor takes the whole tag it stands in', () => {
    assert.equal(press('1girl, long ha^ir, smile'), '1girl, ([long hair]:1.05), smile');
    assert.equal(press('A fox sits. It sm^iles. Trees'), 'A fox sits. ([It smiles]:1.05). Trees');
    assert.equal(press('{sun|ra^in}'), '{sun|([rain]:1.05)}');
});

test('a weighed part changes its number and loses its brackets at 1', () => {
    assert.equal(press('(red [fox]:1.05)'), '(red ([fox]:1.05):1.05)');
    assert.equal(press('([red fox]:1.05), a'), '([red fox]:1.1), a');
    assert.equal(press('(red fo^x:1.95), a'), '([red fox]:2.0), a');
    assert.equal(press('([red fox]:1.05), a', -0.05), '[red fox], a');
    assert.equal(press('[(red fox:1.2)]'), '([red fox]:1.25)');
    assert.equal(press('(f^ox)'), '([fox]:1.15)');
});

test('the brackets of a tag are not a weight', () => {
    assert.equal(press('saber \\(fa^te\\), sword'), '([saber \\(fate\\)]:1.05), sword');
});

test('the weight stays within bounds and nothing is weighed where nothing stands', () => {
    assert.equal(press('([fox]:0.0)', -0.05), '([fox]:0.0)');
    assert.equal(press('([fox]:3.0)'), '([fox]:3.0)');
    assert.equal(press('fox, ^, owl'), null);
    assert.equal(press('^'), null);
});
