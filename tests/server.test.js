import { server } from './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fetchPictures, fetchTags } from '../web/comfy/library.js';
import { userFile } from '../web/comfy/userdata.js';
import { LoraCatalog } from '../web/lora/catalog.js';

test('reads a user file, nothing while there is none, and fails loudly on trouble', async () => {
    server({ '/userdata/a.json': () => [200, { x: 1 }], '/userdata/broken.json': () => [500, {}] });
    assert.deepEqual(await userFile('a.json').read(), { x: 1 });
    assert.equal(await userFile('none.json').read(), undefined);
    await assert.rejects(userFile('broken.json').read(), /500/);
});

test('writes a user file over the old one', async () => {
    const asked = server({ '/userdata/': () => [200, {}] });
    await userFile('a.json').write('{}', { keepalive: true });
    assert.deepEqual(asked, [{ url: '/userdata/a.json?overwrite=true', method: 'POST', body: '{}' }]);
});

test('says that ComfyUI must be restarted when the library is not there', async () => {
    server({});
    await assert.rejects(fetchPictures({ limit: 1 }), /перезапустите ComfyUI/);
    assert.deepEqual(await fetchTags(), []);
});

const item = (name, more) => ({
    name, file: `${name.replace('/', '\\')}.safetensors`, title: name, tags: [], words: [], base: 'Anima', preview: '', nsfwLevel: 0, ...more,
});

test('says that there is no list of LoRAs before ComfyUI is restarted', async () => {
    server({});
    const catalog = new LoraCatalog();
    assert.equal(await catalog.connect(), false);
});

test('searches the catalogue and finds the file of a name', async () => {
    server({
        '/anima-studio/loras': () => [200, {
            items: [item('anima/ink', { tags: ['style'], words: ['inkwash'] }), item('anima/fox'), item('other', { base: 'SDXL' })],
        }],
    });
    const catalog = new LoraCatalog();
    assert.equal(await catalog.connect(), true);
    const names = (found) => found.map((entry) => entry.name);
    assert.deepEqual(names(catalog.search({ query: 'style anima' })), ['anima/ink']);
    assert.deepEqual(names(catalog.search({ query: 'INKWASH' })), ['anima/ink']);
    assert.deepEqual(names(await catalog.all('Anima')), ['anima/ink', 'anima/fox']);
    assert.deepEqual(names(catalog.search({ limit: 2 })), ['anima/ink', 'anima/fox']);
    // With the folder, without it, with the separator of Windows
    for (const name of ['anima/fox', 'fox', 'anima\\fox']) assert.equal(catalog.fileOf(name), 'anima\\fox.safetensors');
    assert.equal(catalog.fileOf('gone'), undefined);
});
