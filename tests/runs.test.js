import { reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { addPending, loadPending } from '../web/comfy/pending.js';
import { Runs } from '../web/comfy/runs.js';

const pipeline = { kind: 'Генерация', graph: { save: {} }, stages: null };

// Which tabs hold their locks, that is, are still open
let open = [];
Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
        locks: {
            request: async () => {},
            query: async () => ({ held: open.map((id) => ({ name: `anima-studio:${id}` })) }),
        },
    },
});

// ComfyUI that does what a test tells it, and a listener that writes everything down
function setup({ answer = { ok: true }, queued = [], history = {} } = {}) {
    const calls = [];
    const api = {
        clientId: 'me',
        post: async (url, body) => {
            calls.push(['post', url, body]);
            if (answer instanceof Error) throw answer;
            return answer;
        },
        queued: async () => new Set(queued),
        history: async (id) => history[id],
        unqueue: async (ids) => calls.push(['unqueue', ids]),
        interrupt: async (id) => calls.push(['interrupt', id]),
    };
    const heard = [];
    const note = (name) => (...rest) => heard.push([name, ...rest]);
    const listener = Object.fromEntries(['status', 'queueChanged', 'progress', 'result', 'lost', 'idle']
        .map((name) => [name, note(name)]));
    const of = (name) => heard.filter(([each]) => each === name).map(([, ...rest]) => rest);
    return { runs: new Runs(api, listener), calls, of };
}

beforeEach(() => {
    reset();
    open = ['me', 'other'];
});

test('keeps a queued run with its kind and owner, and writes the settings into the picture', async () => {
    const { runs, calls } = setup();
    const id = await runs.send(pipeline, { seed: 7 });
    assert.deepEqual(loadPending()[id], { kind: 'Генерация', seed: 7, stages: null, owner: 'me' });
    const [, url, body] = calls[0];
    assert.equal(url, '/prompt');
    assert.equal(body.prompt_id, id);
    assert.deepEqual(body.extra_data.extra_pnginfo.anima_studio, { seed: 7 });
    await runs.send(pipeline, { lab: {} });
    assert.equal('extra_data' in calls[1][2], false);
});

test('tells why ComfyUI refused a run and forgets it', async () => {
    const node_errors = { 4: { class_type: 'KSampler', errors: [{ message: 'no such', details: 'sampler' }] } };
    const { runs, of } = setup({ answer: { ok: false, json: async () => ({ node_errors }) } });
    assert.equal(await runs.send(pipeline, {}), false);
    assert.deepEqual(of('status'), [['Ошибка: KSampler: no such sampler']]);
    assert.deepEqual(loadPending(), {});
});

test('tells that ComfyUI does not answer', async () => {
    const { runs, of } = setup({ answer: new Error('offline') });
    assert.equal(await runs.send(pipeline, {}), false);
    assert.deepEqual(of('status'), [['ComfyUI не отвечает: offline']]);
    assert.deepEqual(loadPending(), {});
});

test('sends nothing of a series after it is called off', async () => {
    const { runs, calls } = setup();
    const calledOff = runs.series();
    assert.ok(await runs.sendUnless(calledOff, pipeline, {}));
    await runs.stopAll();
    assert.equal(calledOff(), true);
    const sent = calls.filter(([, url]) => url === '/prompt').length;
    assert.equal(await runs.sendUnless(calledOff, pipeline, {}), false);
    assert.equal(calls.filter(([, url]) => url === '/prompt').length, sent);
});

test('takes a run back if the series is called off while it is on its way', async () => {
    const { runs, calls } = setup();
    let off = false;
    const calledOff = () => {
        const was = off;
        off = true;
        return was;
    };
    assert.equal(await runs.sendUnless(calledOff, pipeline, {}), false);
    assert.ok(calls.some(([name]) => name === 'unqueue'));
    assert.deepEqual(loadPending(), {});
});

test('catches up: keeps the waiting runs, gives out the finished, reports the vanished', async () => {
    const history = { done: { outputs: {} } };
    const { runs, of } = setup({ queued: ['waiting'], history });
    for (const id of ['waiting', 'done', 'gone']) addPending(id, { owner: 'me' });
    await runs.collect();
    assert.deepEqual(of('result').map(([, , id]) => id), ['done']);
    assert.deepEqual(of('lost'), [['gone']]);
    assert.deepEqual(Object.keys(loadPending()), ['waiting']);
});

test('stops its own runs and those of closed tabs, not those of an open one', async () => {
    const { runs, calls } = setup({ queued: ['mine', 'theirs', 'orphan'] });
    addPending('mine', { owner: 'me' });
    addPending('theirs', { owner: 'other' });
    addPending('orphan', { owner: 'closed' });
    await runs.stopAll();
    assert.deepEqual(calls.find(([name]) => name === 'unqueue')[1], ['mine', 'orphan']);
    assert.deepEqual(Object.keys(loadPending()), ['theirs']);
});
