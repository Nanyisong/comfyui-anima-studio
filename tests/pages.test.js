import { reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { GeneratePage } from '../web/pages/generate.js';
import { UpscalePage } from '../web/pages/upscale.js';
import { fakeStudio } from './studio.js';

beforeEach(reset);

const image = { file: 'anima-studio/a.png', width: 800, height: 600 };

test('says why a generation cannot start, and queues nothing then', async () => {
    const studio = fakeStudio({ controlOn: true, controlImage: null });
    const page = new GeneratePage(studio);
    assert.match(page.problem(), /образец не выбрана/);
    await page.run();
    assert.equal(studio.sent.length, 0);
    Object.assign(studio.values, { controlOn: false, autoDetail: true, detailFace: false, detailHand: false, detailOwn: ' ' });
    assert.match(page.problem(), /не отмечено/);
});

test('queues as many runs as asked, counting on from a fixed seed', async () => {
    const studio = fakeStudio({ prompt: 'a {x|x} cat', seed: 5, runs: 3 });
    await new GeneratePage(studio).run();
    assert.deepEqual(studio.sent.map((run) => run.snapshot.seed), [5, 6, 7]);
    assert.deepEqual(studio.sent.map((run) => run.pipeline.graph.sampler.inputs.seed), [5, 6, 7]);
    // The template is kept beside what it became
    assert.equal(studio.sent[0].snapshot.prompt, 'a x cat');
    assert.equal(studio.sent[0].snapshot.template.prompt, 'a {x|x} cat');
    assert.equal(studio.said.at(-1), 'В очереди');
});

test('stops a series at the first run that was not accepted', async () => {
    const studio = fakeStudio({ runs: 3 });
    let asked = 0;
    studio.runs.sendUnless = async () => { asked++; return false; };
    await new GeneratePage(studio).run();
    assert.equal(asked, 1);
});

test('takes the settings of a picture and fixes its seed', () => {
    const studio = fakeStudio({ autoDetail: true, controlOn: true });
    const page = new GeneratePage(studio);
    page.apply = (values) => Object.assign(studio.values, values);
    page.applySnapshot({ prompt: 'from a picture', seed: 11 });
    const { values } = studio;
    assert.deepEqual([values.prompt, values.seed, values.randomSeed], ['from a picture', 11, false]);
    // What the picture does not mention was off when it was made
    assert.deepEqual([values.autoDetail, values.controlOn], [false, false]);
});

test('applies only known settings of the right kind, with a size the fields hold', () => {
    const studio = fakeStudio();
    new GeneratePage(studio).apply({ width: 1001, steps: 12, prompt: 5, nonsense: 1, loras: [{ name: 'a' }] });
    const { values } = studio;
    assert.equal(values.width, 1000);
    assert.equal(values.full.steps, 12);
    assert.notEqual(values.prompt, 5);
    assert.equal('nonsense' in values, false);
    // Half of an entry, as a picture tells it, is made whole
    assert.deepEqual(values.loras, [{ name: 'a', title: 'a', words: [], preview: '', nsfwLevel: 0, strength: 1, clipStrength: 1, active: true }]);
});

test('reworks a picture with the prompt of its own tab', async () => {
    const studio = fakeStudio({ upscaleImage: image, upscalePrompt: 'sharp {y|y}', prompt: 'common', seed: 3, runs: 2 });
    await new UpscalePage(studio).run();
    assert.equal(studio.sent.length, 2);
    const [{ pipeline, snapshot }] = studio.sent;
    assert.equal(pipeline.kind, 'Апскейл');
    assert.deepEqual([snapshot.prompt, snapshot.source, snapshot.seed], ['sharp y', image.file, 3]);
    assert.equal(snapshot.template.prompt, 'sharp {y|y}');
});

test('reworks nothing while a template names a missing list', async () => {
    const studio = fakeStudio({ upscaleImage: image });
    studio.templateProblem = () => 'Нет списка';
    await new UpscalePage(studio).run();
    assert.equal(studio.sent.length, 0);
    assert.deepEqual(studio.said, ['Нет списка']);
});
