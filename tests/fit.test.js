import test from 'node:test';
import assert from 'node:assert/strict';

import { onPicture } from '../web/data/fit.js';

const box = { width: 600, height: 400, naturalWidth: 200, naturalHeight: 300 };

test('tells a picture from the bare margins beside it', () => {
    // 267 wide in the middle of the 600: from 167 to 433
    assert.equal(onPicture(box, 300, 200), true);
    assert.equal(onPicture(box, 170, 5), true);
    assert.equal(onPicture(box, 160, 200), false);
    assert.equal(onPicture(box, 440, 200), false);
});

test('and from those above and below a wide one', () => {
    const wide = { ...box, naturalWidth: 600, naturalHeight: 200 };
    assert.equal(onPicture(wide, 5, 200), true);
    assert.equal(onPicture(wide, 300, 90), false);
    assert.equal(onPicture(wide, 300, 310), false);
});

test('there is nothing to hit before the picture has loaded', () => {
    assert.equal(onPicture({ ...box, naturalWidth: 0, naturalHeight: 0 }, 300, 200), false);
});
