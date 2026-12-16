import { byId, reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { previewOf } from '../web/comfy/api.js';
import { EndlessLoop } from '../web/blocks/endless.js';
import { cornerOf, hostOf, LivePreview } from '../web/blocks/live-preview.js';
import { SettingsPage } from '../web/pages/settings.js';
import { RunReports } from '../web/blocks/reports.js';
import { Runs } from '../web/comfy/runs.js';
import { DEFAULTS } from '../web/core/settings.js';

beforeEach(reset);

const message = (event, format, ...bytes) => {
    const data = new DataView(new ArrayBuffer(8 + bytes.length));
    data.setUint32(0, event);
    data.setUint32(4, format);
    bytes.forEach((byte, index) => data.setUint8(8 + index, byte));
    return data.buffer;
};

test('takes the picture out of a preview message of ComfyUI and nothing out of another', async () => {
    const picture = previewOf(message(1, 1, 255, 216));
    assert.equal(picture.type, 'image/jpeg');
    assert.deepEqual([...new Uint8Array(await picture.arrayBuffer())], [255, 216]);
    assert.equal(previewOf(message(1, 2, 137)).type, 'image/png');
    assert.equal(previewOf(message(3, 1, 0)), null);
    assert.equal(previewOf(message(1, 1)), null);
});

test('asks for previews when wanted and gives them to the run being drawn', async () => {
    let socket;
    const sent = [];
    const api = {
        clientId: 'me',
        post: async (url, body) => (sent.push(body), { ok: true }),
        connect: (onMessage, onOpen, onPreview) => { socket = { onMessage, onPreview }; },
        history: async () => undefined,
        queued: async () => new Set(),
    };
    const shown = [];
    let wanted = true;
    const listener = {
        status() {}, queueChanged() {}, progress() {},
        wantsPreview: () => wanted && new RunReports({ values: { livePreview: true } }).wantsPreview(),
        previewEvery: () => 10,
        preview: (id, picture, { value }) => shown.push([id, picture, value]),
    };
    const runs = new Runs(api, listener);
    const interval = globalThis.setInterval;
    globalThis.setInterval = () => 0;
    runs.follow();
    globalThis.setInterval = interval;

    const id = await runs.send({ kind: 'k', graph: {}, stages: null }, {});
    assert.deepEqual(sent[0].extra_data, { preview_method: 'auto', anima_studio_preview_every: 10 });
    socket.onPreview('before the run begins');
    socket.onMessage({ type: 'progress', data: { prompt_id: id, node: '1', value: 1, max: 10 } });
    socket.onPreview('drawn');
    socket.onMessage({ type: 'progress', data: { prompt_id: 'somebody else', node: '1', value: 1, max: 10 } });
    socket.onPreview('still ours');
    assert.deepEqual(shown, [[id, 'drawn', 1], [id, 'still ours', 1]]);

    wanted = false;
    await runs.send({ kind: 'k', graph: {}, stages: null }, {});
    assert.equal('extra_data' in sent[1], false);
});

test('shows the preview of every tenth step unless told otherwise', () => {
    const shown = [];
    const values = { livePreview: true, livePreviewEvery: DEFAULTS.livePreviewEvery };
    const reports = new RunReports({ values, preview: { show: (id, picture) => shown.push(picture) } });
    for (let value = 1; value <= 30; value++) reports.preview('a', value, { value, max: 30 });
    // Not that of the last step
    assert.deepEqual(shown.splice(0), [10, 20]);
    // A field left empty stands for every step
    values.livePreviewEvery = 0;
    reports.preview('a', 'every', { value: 3, max: 30 });
    values.livePreview = false;
    reports.preview('a', 'off', { value: 4, max: 30 });
    assert.deepEqual(shown, ['every']);
});

test('keeps the preview until the result has been drawn, and leaves the next one be', async () => {
    let drawn;
    byId('result').decode = () => new Promise((done) => { drawn = done; });
    const preview = new LivePreview();
    const settle = () => new Promise((done) => setTimeout(done));

    preview.show('a', new Blob(['1']));
    preview.handOver(Promise.resolve());
    await settle();
    assert.equal(byId('preview').hidden, false);
    drawn();
    await settle();
    assert.equal(byId('preview').hidden, true);

    preview.show('a', new Blob(['2']));
    preview.handOver(Promise.resolve());
    await settle();
    preview.show('b', new Blob(['3']));
    drawn();
    await settle();
    assert.equal(byId('preview').hidden, false);
});

test('asks for the preview through the decoder only when the sharper one is chosen', () => {
    const of = (values) => new RunReports({ values }).wantsPreview();
    assert.equal(of({ livePreview: true, sharpPreview: DEFAULTS.sharpPreview }), 'auto');
    assert.equal(of({ livePreview: true, sharpPreview: true }), 'taesd');
    assert.equal(of({ livePreview: false, sharpPreview: true }), false);
});

test('says under the choice that the decoder is missing, and offers it', () => {
    let file = { state: 'missing', text: 'optional' };
    const page = new SettingsPage({ components: { stateOf: (id) => (id === 'preview' ? file : null) } });
    const seen = () => {
        page.showDecoder();
        return [byId('decoderSetup').hidden, byId('decoderGet').hidden];
    };
    assert.deepEqual(seen(), [false, false]);
    file = { state: 'loading', text: '40%' };
    assert.deepEqual(seen(), [false, true]);
    assert.equal(byId('decoderState').textContent, '40%');
    file = { state: 'present', text: 'found' };
    assert.equal(seen()[0], true);
    // A server that knows of no such file
    file = null;
    assert.equal(seen()[0], true);
});

test('has a button that stops the run of the preview shown', () => {
    const stopped = [];
    const preview = new LivePreview((id) => stopped.push(id));
    preview.show('a', new Blob(['1']));
    assert.equal(byId('previewBox').hidden, false);
    byId('previewStop').fire('click');
    assert.deepEqual(stopped, ['a']);
    assert.equal(byId('previewBox').hidden, true);
    // A preview of it that was still on its way stays away
    preview.show('a', new Blob(['2']));
    assert.equal(byId('previewBox').hidden, true);
});

test('keeps repeating after a run stopped by that button, and gives up after another', async () => {
    const sent = [];
    const studio = {
        values: { tab: 'generate', seed: 1 }, fields: { randomSeed: { checked: true } },
        form: { wrongField: () => null }, save() {}, status() {}, setSeed() {}, randomSeed: () => sent.length,
        runs: { send: async () => { sent.push(`run${sent.length}`); return sent.at(-1); } },
    };
    let graph = 0;
    const loop = new EndlessLoop(studio, { problem: () => '', generation: async () => ({ pipeline: { graph: graph++ }, snapshot: {} }) });
    const settle = () => new Promise((done) => setTimeout(done));
    loop.toggle();
    await settle();
    loop.skip('run0');
    loop.ended('run0', false);
    await settle();
    assert.deepEqual(sent, ['run0', 'run1']);
    loop.ended('run1', false);
    assert.equal(loop.on, false);
});

test('tells how long a picture was drawn', () => {
    const said = [];
    const at = (type, timestamp) => [type, { timestamp }];
    const status = { status_str: 'success', messages: [at('execution_start', 1000), at('execution_success', 6440)] };
    const reports = new RunReports({
        status: (text) => said.push(text), stage: { result() {} }, gallery: { refresh() {} },
        page: () => ({ endless: { ended() {} }, grid: { arrived() {} } }),
    });
    reports.result({}, { outputs: {}, status }, 'a');
    reports.result({}, { outputs: { inpaint: { sizes: ['768x768'] } }, status }, 'b');
    assert.deepEqual(said, ['Готово за 5.4 с', 'Готово, перерисовано в 768x768 (5.4 с)']);
});

test('finds the corner of a picture that does not fill its room', () => {
    const corner = (clientWidth, clientHeight) => cornerOf({ clientWidth, clientHeight, naturalWidth: 100, naturalHeight: 200 });
    assert.deepEqual(corner(600, 800), { top: 0, right: 100 });
    assert.deepEqual(corner(300, 800), { top: 100, right: 0 });
    assert.deepEqual(cornerOf({ clientWidth: 300, clientHeight: 800, naturalWidth: 0, naturalHeight: 0 }), { top: 0, right: 0 });
});

test('lays the preview over the work area of the tab its run was sent from', () => {
    const of = (tab, from, result = false, spots = true) => hostOf({ tab, from, result, spots });
    assert.equal(of('canvas', 'canvas'), 'canvasBoard');
    assert.equal(of('inpaint', 'inpaint'), 'paintStage');
    assert.equal(of('detail', 'detail'), 'spotsView');
    // The result or a detailer without places shows it where the result is
    assert.equal(of('inpaint', 'inpaint', true), null);
    assert.equal(of('detail', 'detail', false, false), null);
    // Another run does not cover what is being worked on
    assert.equal(of('inpaint', 'generate'), null);
    assert.equal(of('canvas', 'generate'), null);
    assert.equal(of('generate', 'generate'), null);
});
