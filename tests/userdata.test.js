import { reset } from './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { userFile } from '../web/comfy/userdata.js';

test('a file of the user is asked for under the user ComfyUI has, if it has several', async () => {
    reset();
    const sent = [];
    globalThis.fetch = async (url, options = {}) => {
        sent.push(options.headers?.['Comfy-User']);
        return { ok: false, status: 404 };
    };
    const file = userFile('x.json');
    await file.read();
    localStorage.setItem('Comfy.userId', 'anna_1');
    await file.read();
    await file.write('{}', { keepalive: true });
    assert.deepEqual(sent, [undefined, 'anna_1', 'anna_1']);
});
