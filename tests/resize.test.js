import test from 'node:test';
import assert from 'node:assert/strict';

import { COLUMNS, widthAfter } from '../web/blocks/resize.js';

test('a column on the left grows as its edge goes right, one on the right shrinks', () => {
    assert.equal(widthAfter(400, 50, COLUMNS.form), 450);
    assert.equal(widthAfter(300, 50, COLUMNS.films), 250);
    assert.equal(widthAfter(300, -50, COLUMNS.films), 350);
});

test('and stays within its limits', () => {
    assert.equal(widthAfter(400, 5000, COLUMNS.form), 720);
    assert.equal(widthAfter(400, -5000, COLUMNS.form), 300);
});
