import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LoraCatalog } from '../web/lora/catalog.js';
import { turboChoices } from '../web/lora/turbo.js';
import { loraServer } from '../web/comfy/loras.js';

const item = (file, base) => ({ name: file.replace('.safetensors', ''), file, base, title: file, tags: [], words: [] });

test('a turbo LoRA without metadata is offered when its file or a search names it', async (context) => {
    const items = [
        item('anima-turbo.safetensors', 'Anima'), item('new/anima_turbo_8.safetensors', ''),
        item('turbo_of_something.safetensors', ''), item('xl_turbo.safetensors', 'SDXL'),
    ];
    context.mock.method(loraServer, 'list', async () => items);
    const catalog = new LoraCatalog();
    await catalog.connect();
    const files = items.map((each) => each.file);
    const offered = (query) => turboChoices(catalog, files, query).map((each) => each.file);
    assert.deepEqual(offered(''), ['anima-turbo.safetensors', 'new/anima_turbo_8.safetensors']);
    assert.deepEqual(offered('something'), ['turbo_of_something.safetensors']);
    assert.deepEqual(offered('xl'), []);
});
