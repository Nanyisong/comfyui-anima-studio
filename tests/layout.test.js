import './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanBlocks, MAX_BLOCKS, newBlock, regionsOf, resizeRect, SAFE_BLOCKS } from '../web/data/layout.js';
import { expandSettings } from '../web/data/templates.js';
import { GeneratePage, generationParams } from '../web/pages/generate.js';
import { t } from '../web/i18n/index.js';
import { GenerationPipeline } from '../web/pipelines/generation.js';
import { fakeStudio } from './studio.js';
import { LayoutBlock } from '../web/blocks/layout.js';

const left = { x: 0.04, y: 0.1, w: 0.4, h: 0.9, text: 'red woman' };
const right = { x: 0.56, y: 0.1, w: 0.4, h: 0.9, text: 'silver man' };
const sky = { x: 0, y: 0, w: 1, h: 1, text: 'sunset sky' };

test('keeps what a picture brought within bounds', () => {
    const blocks = cleanBlocks([null, { x: 'a' }, { ...left, pose: 'stand', text: 5 }, ...Array(MAX_BLOCKS).fill(left)]);
    assert.equal(blocks.length, MAX_BLOCKS);
    assert.deepEqual(blocks[0], { ...left, text: '5' });
    assert.deepEqual(cleanBlocks('nonsense'), []);
    assert.deepEqual(resizeRect({ x: 0.5, y: 0, w: 0.2, h: 1 }, 1, -2), { x: 0.5, y: 0, w: 0.5, h: 0.1 });
    // A new region goes where there is room
    assert.ok(newBlock([newBlock([])]).x > 0.5);
});

test('warns once there are more regions than were measured', () => {
    const block = new LayoutBlock(fakeStudio({ regions: Array(SAFE_BLOCKS + 1).fill(left) }));
    block.show();
    assert.equal(document.getElementById('regionsMany').hidden, false);
});

test('refuses to draw with a node that would leave regions out', () => {
    const studio = fakeStudio({ regionsOn: true, regions: [left] });
    const page = new GeneratePage(studio);
    page.layout.setup({ hasRegionsNode: false });
    assert.equal(page.problem(), t('regions.missing'));
});

test('takes the regions with a text', () => {
    assert.deepEqual(regionsOf({ regionsOn: true, regions: [sky, { ...right, text: ' ' }, left] }), [sky, left]);
    assert.equal(regionsOf({ regionsOn: true, regions: [{ ...left, text: '' }] }), null);
    assert.equal(regionsOf({ regionsOn: false, regions: [left] }), null);
});

test('puts the pre-prompt before the text of every region that has one', () => {
    const made = regionsOf({ regionsOn: true, regionsPrefix: 'adult woman, ', regions: [left, { ...right, text: '' }] });
    assert.deepEqual(made.map((block) => block.text), ['adult woman, red woman']);
    const { regions, regionsPrefix } = expandSettings({ prompt: '', regionsPrefix: '{a|a} hat', regions: [left] }, {}, 1);
    assert.equal(regionsOf({ regionsOn: true, regions, regionsPrefix })[0].text, 'a hat, red woman');
});

const run = (settings) => {
    const studio = fakeStudio({ prompt: 'safe, 2people', regionsOn: true, regions: [left, right], ...settings });
    return new GenerationPipeline(generationParams(studio.runValues(studio.fill(1)))).graph;
};

test('samples with the model and the prompt of the regions node', () => {
    const graph = run({ width: 1000, height: 800, ratio: 'custom' });
    const { prompt, clip, text_1: first, text_2: second } = graph.regions.inputs;
    assert.deepEqual([prompt, first, second, clip], ['safe, 2people', 'red woman', 'silver man', ['clip', 0]]);
    assert.deepEqual(graph.sampler.inputs.model, ['regions', 0]);
    assert.deepEqual(graph.sampler.inputs.positive, ['regions', 1]);
    assert.deepEqual([graph.regions.inputs.soft_borders, run({ regionsSoft: true }).regions.inputs.soft_borders], [false, true]);
    const { x, y } = graph.region_mask_2.inputs;
    assert.deepEqual([x, y], [Math.round(0.56 * graph.canvas_mask.inputs.width), Math.round(0.1 * graph.canvas_mask.inputs.height)]);
});

test('gives the node whole rectangles, which it divides itself', () => {
    const graph = run({ regions: [sky, left] });
    assert.deepEqual([graph.regions.inputs.mask_2, graph.region_box_1.inputs.width], [['region_mask_2', 0], graph.canvas_mask.inputs.width]);
});

test('redraws a place with the text of its region alone, the rest with the common one', () => {
    const graph = run({ autoDetail: true, finder: 'sam3.safetensors' });
    const { positive, model, clip, regions } = graph.detail.inputs;
    assert.deepEqual([positive, clip], [['positive', 0], ['clip', 0]]);
    assert.notDeepEqual(model, ['regions', 0]);
    assert.deepEqual(JSON.parse(regions), [left, right].map(({ text, ...box }) => ({ ...box, prompt: `safe, 2people, ${text}` })));
});

test('upscales in the regions, without the reference', () => {
    const plain = run({ autoUpscale: true, upscaleRedraw: true });
    assert.deepEqual([plain.upscale_sampler.inputs.model, plain.upscale_sampler.inputs.positive], [['regions', 0], ['regions', 1]]);
    const referred = run({ autoUpscale: true, upscaleRedraw: true, refOn: true, refImage: { file: 'a.png' }, refModel: 'ref.safetensors' });
    assert.deepEqual(referred.upscale_sampler.inputs.model, ['upscale_regions', 0]);
    assert.notDeepEqual(referred.upscale_regions.inputs.model, referred.regions.inputs.model);
    const own = run({ autoUpscale: true, upscaleRedraw: true, upscalePrompt: 'sharp' });
    assert.deepEqual(own.upscale_sampler.inputs.positive, ['upscale_positive', 0]);
    assert.notDeepEqual(own.upscale_sampler.inputs.model, ['regions', 0]);
});

test('leaves the graph alone while the regions are off, and fills the templates of the texts', () => {
    const off = run({ regionsOn: false });
    assert.equal(off.regions, undefined);
    assert.deepEqual(off.sampler.inputs.positive, ['positive', 0]);
    const { regions } = expandSettings({ prompt: '', regions: [{ ...left, text: '{a|a} cat' }] }, {}, 1);
    assert.equal(regions[0].text, 'a cat');
});

test('the block takes rectangles of an earlier shape, as an old visit left them', () => {
    const studio = fakeStudio({ regions: [{ x: 0.1, y: 0.1, w: 0.3, h: 0.8, pose: 'stand', text: 'old one' }] });
    new LayoutBlock(studio).refresh();
    assert.deepEqual(Object.keys(studio.values.regions[0]), ['x', 'y', 'w', 'h', 'text']);
});
