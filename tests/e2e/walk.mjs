// Walks every tab of the studio in a headless browser against a made-up ComfyUI and writes
// down what the page sent and showed. Record before a change and after it, then compare:
//
//     node tests/e2e/walk.mjs before.json
//     node tests/e2e/walk.mjs after.json
//     node tests/e2e/compare.mjs before.json after.json
//
// Needs only Node and Edge or Chrome, whose path may be given in BROWSER: ComfyUI is made up
// by fake-comfy.mjs. With the address of a running one in COMFY the page and the lists of
// models are its own; nothing is queued, uploaded or written there, such requests are
// answered here. The browser has a profile of its own.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { deflateSync, crc32 } from 'node:zlib';

import { startComfy } from './fake-comfy.mjs';

const [out] = process.argv.slice(2);
if (!out) throw new Error('Where to write the log: node tests/e2e/walk.mjs log.json');
const dir = mkdtempSync(join(tmpdir(), 'anima-walk-')).replaceAll('\\', '/');
const comfy = process.env.COMFY ? null : await startComfy();
const BASE = process.env.COMFY ?? `http://127.0.0.1:${comfy.address().port}`;
const BROWSER = process.env.BROWSER ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const log = [];
let label = '';
const note = (what, value) => {
    log.push({ what, value });
    console.log(what, JSON.stringify(value)?.slice(0, 110) ?? '');
};

function chunk(type, data) {
    const head = Buffer.alloc(4);
    head.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(crc32(body));
    return Buffer.concat([head, body, crc]);
}
function png(text) {
    const header = Buffer.from([0, 0, 0, 64, 0, 0, 0, 64, 8, 2, 0, 0, 0]);
    const rows = Buffer.alloc(64 * (1 + 64 * 3), 90);
    for (let y = 0; y < 64; y++) rows[y * 193] = 0;
    return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header),
        ...(text ? [chunk('tEXt', Buffer.from(text, 'latin1'))] : []), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}
const picture = png();
writeFileSync(`${dir}/from.png`, png('parameters\0a red fox, forest\nNegative prompt: blurry\nSteps: 20, CFG scale: 5, Seed: 11, Size: 512x768'));

// ---------------- the made-up ComfyUI ----------------
const files = {
    'anima-studio-lists.json': JSON.stringify({ zz: 'mountain lake', people: 'a\nb' }),
};
const runs = new Map();
let released = new Set();
let uploads = 0;
const saved = { prompt: 'saved prompt, {zz}', negative: 'saved negative', seed: 5, steps: 12, cfg: 2, ratio: '1:1', megapixels: 0.6, source: 'anima-studio/u.png', template: { prompt: 'tpl {zz}' } };
const library = [{ name: 'AnimaStudio_00001_.png', mtime: 1, favorite: false, texts: { anima_studio: JSON.stringify(saved) } }];

const fakeLora = (name, words = []) => ({
    name, file: `${name.replace('/', '\\')}.safetensors`, folder: 'anima', title: name.split('/')[1], base: 'Anima',
    tags: [], words, strength: 1, clipStrength: 1, preview: '', nsfwLevel: 0,
});
const components = [
    { id: 'model', folder: 'diffusion_models', file: 'anima-aesthetic-v1.1.safetensors', size: 4182230656, required: true, role: 'model' },
    { id: 'encoder', folder: 'text_encoders', file: 'qwen_3_06b_base.safetensors', size: 1192135096, required: true, role: 'encoder' },
    { id: 'vae', folder: 'vae', file: 'qwen_image_vae.safetensors', size: 253806246, required: true, role: 'vae' },
    { id: 'turbo', folder: 'diffusion_models', file: 'anima-turbo-v1.2.safetensors', size: 4182230656, required: false, role: 'turbo' },
    { id: 'preview', folder: 'vae_approx', file: 'lighttaew2_1.safetensors', size: 45274004, required: false, role: 'preview' },
];
const fetched = new Map();
const loras = [
    fakeLora('anima/anima-turbo-lora-v0.2'), fakeLora('anima/Turbo-ANIMA-v4'),
    fakeLora('anima/amber', ['ambergris']), fakeLora('anima/basalt', ['basaltic']),
];

function answer(url, request) {
    const { pathname, searchParams } = new URL(url);
    const post = request.method === 'POST';
    const json = (value, status = 200) => ({ status, type: 'application/json', body: JSON.stringify(value) });
    if (pathname === '/prompt') {
        const body = JSON.parse(request.postData);
        const id = body.prompt_id ?? crypto.randomUUID();
        runs.set(id, body.prompt);
        note('POST /prompt', body);
        return json({ prompt_id: id });
    }
    if (pathname === '/queue' && !post) {
        const waiting = [...runs.keys()].filter((id) => !released.has(id)).map((id, at) => [at, id]);
        return json({ queue_running: waiting.slice(0, 1), queue_pending: waiting.slice(1) });
    }
    if (pathname === '/queue' || pathname === '/interrupt') {
        const body = JSON.parse(request.postData);
        // The order of several interrupts is not fixed
        note(`POST ${pathname}`, body);
        for (const id of body.delete ?? [body.prompt_id]) runs.delete(id);
        return json({});
    }
    if (pathname.startsWith('/history/')) {
        const id = pathname.split('/').pop();
        const graph = runs.get(id);
        if (!graph || !released.has(id)) return json({});
        const image = (type) => ({ filename: 'zz.png', subfolder: '', type });
        const outputs = graph.spots ? { spots: { spots: [{ width: 64, height: 64, boxes: [[0, 0, 30, 30], [34, 34, 60, 60]] }] }, overlay: { images: [image('temp')] } }
            : graph.caption ? { caption: { text: [' made caption '] } }
                : graph.show ? { show: { images: [image('temp')] } }
                    : { save: { images: [image(graph.save.class_type === 'SaveImage' ? 'output' : 'temp')] } };
        return json({ [id]: { outputs, status: { status_str: 'success', messages: [] } } });
    }
    if (pathname.startsWith('/userdata/')) {
        const name = decodeURIComponent(pathname.slice('/userdata/'.length));
        if (post) {
            files[name] = request.postData;
            note(`POST userdata ${name}`, JSON.parse(request.postData));
            return json({});
        }
        return name in files ? { status: 200, type: 'application/json', body: files[name] } : { status: 404, body: '' };
    }
    if (pathname === '/upload/image') {
        const name = request.postData?.match(/filename="([^"]+)"/)?.[1] ?? `upload-${++uploads}.png`;
        note('upload', name);
        return json({ name, subfolder: 'anima-studio' });
    }
    if (pathname === '/view') {
        // A depth map not yet drawn
        if (searchParams.get('filename')?.startsWith('depthmap-')) return { status: 404, body: '' };
        return { status: 200, type: 'image/png', body: picture };
    }
    if (pathname === '/anima-studio/components') {
        const items = components.map((each) => ({ ...each, url: null, present: (fetched.get(each.id) ?? 0) > 2 }));
        const jobs = [...fetched].map(([id, polls]) => ({ id, number: 1, done: polls * 30, total: 100, state: polls > 2 ? 'done' : 'loading', error: '', errorParams: {} }));
        for (const id of fetched.keys()) fetched.set(id, fetched.get(id) + 1);
        return json({ items, jobs });
    }
    if (pathname === '/anima-studio/components/download') {
        const body = JSON.parse(request.postData);
        note('POST components download', body);
        fetched.set(body.id, 1);
        return json({});
    }
    if (pathname === '/anima-studio/loras') return json({ items: loras });
    if (pathname === '/anima-studio/library') {
        return json({ total: library.length, items: library });
    }
    if (pathname === '/anima-studio/library/thumb') return { status: 200, type: 'image/png', body: picture };
    if (pathname.startsWith('/anima-studio/library/')) {
        note(`POST ${pathname}`, JSON.parse(request.postData));
        return json({});
    }
    return null;
}

// ---------------- the browser ----------------
const edge = spawn(BROWSER,
    ['--headless=new', '--disable-extensions', '--disable-component-extensions-with-background-pages', '--remote-debugging-port=9333', `--user-data-dir=${dir}/edge`, 'about:blank']);
await sleep(3000);
const [page] = (await (await fetch('http://127.0.0.1:9333/json')).json()).filter((item) => item.type === 'page');
const socket = new WebSocket(page.webSocketDebuggerUrl);
await new Promise((done) => socket.addEventListener('open', done));
let id = 0;
const waiting = new Map();
const send = (method, params = {}) => new Promise((done) => {
    waiting.set(++id, done);
    socket.send(JSON.stringify({ id, method, params }));
});
socket.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    // Apart from the log: they come and go with the timing
    if (m.method === 'Runtime.exceptionThrown') console.log('EXCEPTION', label, m.params.exceptionDetails.exception?.description, JSON.stringify(m.params.exceptionDetails.stackTrace?.callFrames.slice(0, 3).map((f) => `${f.url.split('/static/')[1]}:${f.lineNumber + 1}`)));
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') note('console error', m.params.args.map((a) => a.value ?? a.description));
    if (m.method === 'Fetch.requestPaused') {
        const { requestId, request } = m.params;
        let reply = null;
        try {
            reply = answer(request.url, request);
        } catch (error) {
            note('STUB ERROR', `${request.url} ${error.message}`);
            reply = { status: 500, body: '' };
        }
        if (!reply) send('Fetch.continueRequest', { requestId });
        else {
            send('Fetch.fulfillRequest', {
                requestId,
                responseCode: reply.status,
                responseHeaders: [{ name: 'Content-Type', value: reply.type ?? 'text/plain' }, { name: 'Cache-Control', value: 'no-store' }],
                body: Buffer.from(reply.body).toString('base64'),
            });
        }
        return;
    }
    waiting.get(m.id)?.(m.result ?? m.error);
});
const js = async (expression) => {
    const reply = await send('Runtime.evaluate', { expression: `{ ${expression} }`, returnByValue: true, awaitPromise: true });
    if (reply.exceptionDetails) note('SCRIPT ERROR', `${expression.slice(0, 80)} -> ${reply.exceptionDetails.exception?.description?.slice(0, 200)}`);
    return reply.result?.value;
};

await send('Runtime.enable');
await send('Page.enable');
await send('DOM.enable');
await send('Network.enable');
await send('Network.setCacheDisabled', { cacheDisabled: true });
await send('Emulation.setDeviceMetricsOverride', { width: 1500, height: 900, deviceScaleFactor: 1, mobile: false });
// The page asks for lost results every ten seconds; here every second, to not wait for it
await send('Page.addScriptToEvaluateOnNewDocument', { source: `const every = window.setInterval;
    window.setInterval = (run, ms, ...rest) => every(run, ms === 10000 ? 1000 : ms, ...rest);` });
await send('Fetch.enable', {
    patterns: ['/prompt', '/queue*', '/interrupt', '/history/*', '/userdata/*', '/upload/*', '/view*', '/anima-studio/library*', '/anima-studio/loras*', '/anima-studio/components*']
        .map((path) => ({ urlPattern: `${BASE}${path}` })),
});
// The first load already speaks the language of the walk, not the one of the browser
await send('Page.addScriptToEvaluateOnNewDocument', { source: `if (!localStorage.getItem('anima_studio')) localStorage.setItem('anima_studio', JSON.stringify({ language: '${process.env.LANGUAGE ?? 'ru'}' }))` });
await send('Page.navigate', { url: `${BASE}/anima-studio` });
await sleep(5000);

const image = { file: 'anima-studio/u.png', width: 64, height: 64 };
await js(`localStorage.clear(); localStorage.setItem('anima_studio', JSON.stringify({ language: '${process.env.LANGUAGE ?? 'ru'}', prompt: 'masterpiece, safe, {zz}', negative: 'nsfw',
    model: 'anima_aestheticV11.safetensors', turbo: true, turboLora: 'anima\\\\anima-turbo-lora-v0.2.safetensors',
    loras: [{ name: 'zz/fake', strength: 0.7, clipStrength: 0.7, active: true, words: ['zzword'], preview: '', nsfwLevel: 0 }],
    lorasOn: true, randomSeed: false, seed: 3, controlModelChecked: true,
    upscaleImage: ${JSON.stringify(image)}, detailImage: ${JSON.stringify(image)}, captionImage: ${JSON.stringify(image)},
    inpaintImage: ${JSON.stringify(image)}, controlImage: ${JSON.stringify(image)},
    inpaintStrokes: [{ size: 20, erase: false, points: [[32, 32]] }, { size: 10, erase: false, points: [[10, 10]], color: '#00ff00', alpha: 1, soft: 0 }] }))`);
// What the first load wrote, in the language of the browser, is forgotten with its page
files['anima-studio-lists.json'] = JSON.stringify({ zz: 'mountain lake', people: 'a\nb' });
await send('Page.reload');
await sleep(9000);

const set = (name, value) => js(`const f = document.querySelector('#form').elements['${name}'];
    if (f.type === 'checkbox') { if (f.checked !== ${JSON.stringify(value)}) f.click(); }
    else { f.value = ${JSON.stringify(value)}; f.dispatchEvent(new Event('input', { bubbles: true })); }`);
const type = (selector, value, event = 'input') => js(`const f = document.querySelector('${selector}'); f.value = ${JSON.stringify(value)};
    f.dispatchEvent(new Event('${event}', { bubbles: true }))`);
const click = async (selector, wait = 1500) => {
    await js(`document.querySelector('${selector}').click()`);
    await sleep(wait);
};
const tab = async (name) => {
    await js("document.querySelector('#tabSettings[open]')?.close()");
    return name === 'settings' ? click('#settingsOpen', 700) : click(`#tabs [data-tab=${name}]`, 700);
};
const text = (selector) => js(`document.querySelector('${selector}')?.innerText.replace(/\\s+/g, ' ').trim()`);

// What stands on the screen and in the storage
async function state(name) {
    label = name;
    const dom = await js(`const q = (s) => document.querySelector(s);
        const shown = (s) => Boolean(q(s)?.offsetParent);
        JSON.stringify({
            status: q('#status').textContent, button: q('#generate').textContent, buttonHidden: q('#generate').hidden,
            runs: q('#runsField').hidden, endless: [q('#endless').hidden, q('#endless').textContent],
            shown: ['#tabGenerate', '#tabUpscale', '#tabDetail', '#tabCaption', '#tabInpaint', '#tabFile', '#tabLists', '#tabLora', '#paint', '#grid', '#check', '#labMain', '#spotsView', '#library', '#controlResult', '#autoUpscaleSize'].filter(shown),
            size: q('#size').textContent, loraCount: q('#loraCount').textContent, queue: q('#queue').innerText.replace(/\\s+/g, ' '),
            thumbs: q('#history').children.length, grid: q('#gridCells').children.length, check: q('#checkCells').innerText.replace(/\\s+/g, ' '),
            spots: q('#spotsList').innerText.replace(/\\s+/g, ' '), pictures: [...document.querySelectorAll('#gridCells img, #checkCells img')].length,
            options: Object.fromEntries(['model', 'sampler', 'scheduler', 'ratio', 'controlModel', 'upscaleModel', 'gridParam'].map((n) => [n, [...q('#form').elements[n].options].length])),
            disabled: [...q('#form').elements].filter((e) => e.disabled).map((e) => e.name || e.id).filter(Boolean),
        })`);
    const screen = JSON.parse(dom);
    // The queue is read again when the server says so, which a made-up one does not
    if (!['three queued', 'one taken back'].includes(name)) delete screen.queue;
    note(`screen ${name}`, screen);
    const stored = JSON.parse(await js("localStorage.getItem('anima_studio')"));
    note(`settings ${name}`, stored);
}
const finishRuns = async () => {
    released = new Set(runs.keys());
    // The page asks every ten seconds; wait until it has taken everything, then a moment more
    for (let tries = 0; tries < 60; tries++) {
        await sleep(500);
        const left = await js("Object.keys(JSON.parse(localStorage.getItem('anima_studio_pending') || '{}')).length");
        if (!left) break;
    }
    await sleep(2500);
};

await state('start');

// ---- generation, with the preview of nothing and of everything
await click('#generate');
await state('queued');
if (comfy) {
    const previewing = `[document.querySelector('#preview').offsetParent !== null, document.querySelector('#preview').naturalWidth, document.body.classList.contains('previewing')]`;
    comfy.say(JSON.stringify({ type: 'progress', data: { prompt_id: [...runs.keys()].at(-1), node: 'sampler', value: 10, max: 20 } }));
    // As ComfyUI sends it: a preview (1), of a PNG (2)
    comfy.say(Buffer.concat([Buffer.from([0, 0, 0, 1, 0, 0, 0, 2]), picture]));
    await sleep(500);
    note('preview while drawing', await js(previewing));
    // The walk's picture is square: it leaves room above and below itself
    note('stop button in the corner of the picture', await js(`const i = document.querySelector('#preview'), b = document.querySelector('#previewStop').getBoundingClientRect();
        const r = i.getBoundingClientRect(), side = Math.min(r.width, r.height);
        [Math.round(b.top - r.top - (r.height - side) / 2), Math.round(r.right - (r.width - side) / 2 - b.right)]`));
    if (process.env.SHOT) writeFileSync(process.env.SHOT, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).data, 'base64'));
}
await finishRuns();
if (comfy) note('preview after the result', await js(`[document.querySelector('#preview').hidden, document.body.classList.contains('previewing')]`));
await tab('settings');
await js("document.querySelector('#decoderSetup').scrollIntoView({ block: 'center' })");
note('preview decoder', await js(`[document.querySelector('#decoderSetup').offsetParent !== null, document.querySelector('#decoderState').textContent, document.querySelector('#decoderGet').offsetParent !== null]`));
await tab('generate');
await state('done');

await set('controlOn', true);
await set('controlPrepare', 'gray');
await set('autoDetail', true);
await set('autoUpscale', true);
await sleep(1500);
await click('#generate', 3000);
await state('control, detail, upscale');
await set('controlPrepare', 'lines');
await set('turbo', false);
await set('randomSeed', false);
await click('#generate', 3000);
await set('turbo', true);
await set('controlOn', false);
await set('autoDetail', false);
await set('autoUpscale', false);
await finishRuns();

// ---- the grid
await set('gridOn', true);
await set('gridValues', '3 4');
await click('#generate', 2000);
await finishRuns();
await state('grid');
await click('#gridClose', 500);
await set('gridOn', false);

// ---- upscale
await tab('upscale');
await set('upscalePrompt', 'sharp, {zz}');
await set('runs', '2');
await click('#generate', 2500);
await state('upscale');
await finishRuns();

// ---- detailer: find, say something about a place, redraw
await tab('detail');
await set('detailStyle', 'oil painting');
await set('detailOwn', 'eyes');
await click('#detailFind');
await finishRuns();
await state('found');
await type('#spotsList textarea', 'smiling face, {zz}');
await click('#generate', 2000);
await finishRuns();
await state('detailed');

// ---- inpaint
await tab('inpaint');
await set('inpaintPrompt', 'a hat');
await state('inpaint');
await click('#generate', 4000);
await finishRuns();

// ---- caption
await tab('caption');
await click('#generate', 2000);
await finishRuns();
await state('captioned');
await click('#captionAppend', 700);
await state('appended');

// ---- from a file
await tab('file');
const { root } = await send('DOM.getDocument');
const { nodeId } = await send('DOM.querySelector', { nodeId: root.nodeId, selector: '#fileInput' });
await send('DOM.setFileInputFiles', { nodeId, files: [`${dir}/from.png`] });
await sleep(1500);
note('file info', await text('#fileInfo'));
await click('#fileButtons [data-take=all]');
await state('from file');

// ---- presets
await click('#presetSave', 500);
await type('#presetName', 'zz preset');
await click('#presetConfirm', 2000);
await set('prompt', 'changed prompt');
await type('#presetSelect', 'zz preset', 'change');
await sleep(1000);
await state('preset applied');

// ---- lists and the check of a list
await tab('lists');
await type('#listSelect', 'people', 'change');
await type('#listText', 'a\nb\nc');
await sleep(1500);
await click('#listSample', 300);
note('sample drawn', Boolean(await text('#listResult')));
await click('#listInsert', 500);
await js("document.querySelector('#tabLists details').open = true");
await set('checkSize', '2');
await click('#checkStart', 2500);
await state('check queued');
await finishRuns();
await state('check done');
await click('#checkCells button', 1500);
await state('line dropped');
await click('#checkNext', 2500);
await finishRuns();
await click('#checkClose', 500);
await click('#listAdd', 1200);
await type('#listName', 'renamed', 'change');
await sleep(1200);
await click('#listRemove', 300);
await click('#listRemove', 1500);

// ---- the LoRA lab
await tab('lora');
await sleep(3000);
await js("const c = document.querySelectorAll('#labCards .lora-card'); c[0].click(); c[1].click()");
await type('#labWeights', '0.5');
await type('#labPrompts', 'one {zz}\ntwo');
await type('#labSteps', '9');
await type('.lab-chosen textarea', 'own words');
note('lab button', await text('#generate'));
await click('#generate', 3000);
await state('lab queued');
await finishRuns();
note('lab results', await text('#labResults'));
await js("[...document.querySelectorAll('.lab-strip button')][0].click()");
await sleep(700);
await state('lora taken');

// ---- the gallery and the menu of a picture
await tab('generate');
await click('#result', 700);
await click('#viewerActions [data-action=restore]');
await state('restored');
await click('#result', 700);
await click('#viewerActions [data-action=template]');
await state('template');
await click('#result', 700);
await click('#viewerActions [data-action=upscale]', 2500);
await state('menu upscale');
for (const action of ['detail', 'inpaint', 'caption', 'control']) {
    await tab('generate');
    await click('#result', 700);
    await click(`#viewerActions [data-action=${action}]`, 2500);
    await state(`menu ${action}`);
}
await set('controlOn', false);
await click('#result', 700);
await click('#viewerActions [data-action=favorite]');
await click('#viewerClose', 300);
await click('#openLibrary', 1500);
await click('#librarySelect', 500);
await click('#libraryAll', 500);
await click('#libraryMark', 1500);
await state('library');
await click('#libraryClose', 500);

// ---- endless generation, stop, taking a run back
await tab('generate');
await set('runs', '1');
await set('randomSeed', false);
await click('#endless', 2000);
await state('endless on');
await finishRuns();
await state('endless waits');
await set('prompt', 'something new');
await sleep(2500);
await click('#endless', 700);
await finishRuns();
await set('runs', '3');
await click('#generate', 2500);
await state('three queued');
await click('.queue-card:not(.active) button', 1500);
await state('one taken back');
await click('#interrupt', 2500);
await state('stopped');

// ---- everything as it was after a reload
// What the first load wrote, in the language of the browser, is forgotten with its page
files['anima-studio-lists.json'] = JSON.stringify({ zz: 'mountain lake', people: 'a\nb' });
await send('Page.reload');
await sleep(9000);
await state('reloaded');

// What the recorded scenario does not touch
const q = (e) => js(e);
const check = async (name, expression) => note(`check ${name}`, await q(expression));
const stored = (path) => `JSON.parse(localStorage.getItem('anima_studio'))${path}`;

// LoRA picker: search, add, strength, trigger word, remove
await type('.lora-search', 'a');
await sleep(2500);
await check('found', "document.querySelectorAll('#loras .lora-results .lora-card').length > 0");
await click('#loras .lora-results .lora-card:not(:disabled)', 800);
await check('added', stored(".loras.length"));
await q("const i = document.querySelectorAll('.lora-row')[1].querySelector('[data-key=strength]'); i.value = '0.35'; i.dispatchEvent(new Event('input', { bubbles: true }))");
await check('strength', stored(".loras[1].strength + ' ' + JSON.parse(localStorage.getItem('anima_studio')).loras[1].clipStrength"));
await click('.lora-words button', 500);
await check('word in prompt', stored(".prompt"));
await check('word marked', "document.querySelector('.lora-words button').classList.contains('used')");
await click('.lora-row .lora-name', 1500);
await check('card open', "Boolean(document.querySelector('.lora-dialog .card-panel'))");
await click('.lora-dialog button', 500);
await q("document.querySelectorAll('.lora-row')[1].querySelectorAll('button')[[...document.querySelectorAll('.lora-row')[1].querySelectorAll('button')].findIndex((b) => b.textContent === '✕')].click()");
await check('removed', stored(".loras.length"));
await check('lora count', "document.querySelector('#loraCount').textContent");

// Turbo cards
await check('turbo cards', "document.querySelectorAll('#turboBlock .lora-card').length");
await q("const c = [...document.querySelectorAll('#turboBlock .lora-card')]; (c.find((x) => !x.classList.contains('chosen')) ?? c[0]).click()");
await sleep(1500);
await check('turbo chosen', stored(".turboLora"));
await check('turbo steps field', "[document.querySelector('[name=steps]').value, document.querySelector('[name=turboStrength]').value]");

// Tag completion
await q("const f = document.querySelector('[name=prompt]'); f.focus(); f.value = 'long ha'; f.setSelectionRange(7, 7); f.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }))");
await sleep(500);
await check('tags', "[...document.querySelectorAll('#tagList button')].slice(0, 2).map((b) => b.textContent)");
await q("const f = document.querySelector('[name=prompt]'); f.focus(); f.value = '{ge'; f.setSelectionRange(3, 3); f.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }))");
await sleep(500);
await check('list names', "[...document.querySelectorAll('#tagList button')].slice(0, 2).map((b) => b.textContent)");

// Take buttons and the prompt that follows the picture
await tab('upscale');
await click('#upscaleTake', 2000);
await check('upscale took', stored(".upscaleImage.file"));
await check('upscale prompt', stored(".upscalePrompt"));
await click('#upscaleRemove', 500);
await check('upscale removed', stored(".upscaleImage"));

// Painting with the pointer, undo
await tab('inpaint');
await q("const c = document.querySelector('#paintCanvas'); c.setPointerCapture = () => {}; const b = c.getBoundingClientRect(); const at = (type, dx) => c.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, buttons: type === 'pointerup' ? 0 : 1, clientX: b.left + dx, clientY: b.top + 20, pointerId: 1 })); at('pointerdown', 20); at('pointermove', 40); at('pointerup', 40)");
await check('stroke painted', stored(".inpaintStrokes.length"));
await click('#paintUndo', 500);
await check('stroke undone', stored(".inpaintStrokes.length"));
await set('inpaintBrush', '120');
await check('brush kept', stored(".inpaintBrush"));

// Depth map of the ControlNet block
await tab('generate');
await q("document.querySelector('#controlBlock').open = true");
await set('controlOn', true);
await set('controlPrepare', 'depth');
await sleep(2500);
await finishRuns();
await check('depth preview', "[document.querySelector('#controlResult').hidden, document.querySelector('#controlCaption').textContent]");
await set('controlOn', false);

// Compare before and after, delete, preset removal, loading prompts only
await click('#result', 700);
await check('compare offered', "!document.querySelector('[data-action=compare]').hidden");
await click('#viewerActions [data-action=compare]', 800);
await check('compare open', "!document.querySelector('#compare').hidden");
await click('#compareClose', 300);
await click('#result', 700);
await click('#viewerActions [data-action=delete]', 300);
await click('#viewerActions [data-action=delete]', 1500);
await click('#viewerClose', 300);
await click('#presetSave', 300);
await type('#presetName', 'zz two');
await click('#presetConfirm', 1500);
await click('#presetRemove', 300);
await click('#presetRemove', 1500);
await check('presets left', "document.querySelector('#presetSelect').options.length");
await tab('file');
const doc = await send('DOM.getDocument');
const field = await send('DOM.querySelector', { nodeId: doc.root.nodeId, selector: '#fileInput' });
await send('DOM.setFileInputFiles', { nodeId: field.nodeId, files: [`${dir}/from.png`] });
await sleep(1500);
await click('#fileButtons [data-take=prompt]');
await check('prompt only', stored(".prompt"));
await check('back on generate', stored(".tab"));
await set('prompt', 'with {nolist}');
await click('#generate', 1000);
await check('missing list refused', "document.querySelector('#status').textContent");
// ---- the settings page: pages and blocks switched off, and the choices that moved here
await tab('settings');
await check('components listed', "[...document.querySelectorAll('#componentList .component')].map((row) => row.className)");
await check('notice offered', "[document.querySelector('#missing').hidden]");
await tab('generate');
await check('notice on generate', "[document.querySelector('#missing').hidden, document.querySelector('#missingText').textContent, document.querySelector('#missingGet').hidden]");
await click('#missingGet', 4500);
await check('notice after download', "[document.querySelector('#missing').hidden, document.querySelector('#missingGet').hidden, [...document.querySelectorAll('#componentList .component')].map((row) => row.className)]");
await tab('settings');
await check('settings page', "[!document.querySelector('#tabSettings').hidden, document.querySelectorAll('#featurePages input').length, document.querySelectorAll('#featureBlocks input').length, document.querySelector('#language').value]");
await check('blur and notify here', "[document.querySelector('[name=blurPreviews]').checked, document.querySelector('[name=notify]').checked]");
await js("document.querySelector('[name=blurPreviews]').click()");
await check('blur on', "[document.body.classList.contains('blur-adult'), JSON.parse(localStorage.anima_studio).blurPreviews]");
await js("document.querySelectorAll('#featurePages input')[0].click(); document.querySelectorAll('#featureBlocks input')[2].click()");
await sleep(500);
await check('switched off', "[JSON.parse(localStorage.anima_studio).off, getComputedStyle(document.querySelector('[data-tab=upscale]')).display, getComputedStyle(document.querySelector('#controlBlock')).display]");
await tab('generate');
await check('off block does not run', "[JSON.parse(localStorage.anima_studio).controlOn]");
await js("document.querySelectorAll('#featurePages input')[0].click(); document.querySelectorAll('#featureBlocks input')[2].click(); document.querySelector('[name=blurPreviews]').click()");
await tab('settings');
await tab('generate');
await check('back', "[JSON.parse(localStorage.anima_studio).off, getComputedStyle(document.querySelector('[data-tab=upscale]')).display]");
// The files of the loaders chosen in the settings reach the graph
await tab('settings');
await check('loader choices', "[[...document.querySelector('[name=clipModel]').options].map((o) => o.value), [...document.querySelector('[name=vaeModel]').options].map((o) => o.value)]");
await set('clipModel', 'qwen3vl_4b_fp8_scaled.safetensors');
await set('vaeModel', 'other_vae.safetensors');
await js("document.querySelector('[name=allModels]').click()");
await check('all models shown', "[document.querySelector('[name=model]').options.length, JSON.parse(localStorage.anima_studio).allModels]");
await tab('generate');
await set('prompt', 'plain');
await click('#generate', 1500);
await check('loaders sent', stored(".clipModel"));
// Ids differ from run to run: numbered as they first appear
const ids = new Map();
const written = JSON.stringify(log, null, 1).replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g,
    (uuid) => ids.get(uuid) ?? ids.set(uuid, `id-${ids.size + 1}`).get(uuid));
writeFileSync(out, written);
socket.close();
edge.kill();
await sleep(1000);
try {
    rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 500 });
} catch {
    // The browser may still hold a file of its profile
}
process.exit(0);
