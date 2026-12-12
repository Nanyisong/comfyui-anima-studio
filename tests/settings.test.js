import { fakeElement, reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { SettingsForm } from '../web/core/form.js';
import { DEFAULTS, Settings } from '../web/core/settings.js';

beforeEach(reset);

// A form with the named fields only
function formOf(names) {
    const fields = names.map((name) => fakeElement({ name }));
    for (const field of fields) fields[field.name] = field;
    return { form: fakeElement({ elements: fields }), fields };
}

const NAMES = ['prompt', 'seed', 'lorasOn', 'ratio', 'runs', 'steps', 'cfg', 'turbo', 'turboStrength'];

test('keeps the settings between visits over the starting ones', () => {
    const first = new Settings();
    assert.equal(first.values.prompt, DEFAULTS.prompt);
    first.values.prompt = 'a cat';
    first.store();
    const second = new Settings();
    assert.equal(second.values.prompt, 'a cat');
    assert.equal(second.values.sampler, DEFAULTS.sampler);
    second.values.loras.push({});
    assert.deepEqual(DEFAULTS.loras, []);
});

test('remembers steps and CFG apart for no Turbo and for each Turbo LoRA', () => {
    const settings = new Settings();
    const { values } = settings;
    assert.equal(settings.preset(), values.full);
    Object.assign(values, { turbo: true, turboLora: 'a' });
    settings.preset().steps = 6;
    values.turboLora = 'b';
    assert.equal(settings.preset().steps, 10);
    values.turboLora = 'a';
    assert.equal(settings.preset().steps, 6);
    // Turbo with no LoRA for it draws as without Turbo
    values.turboLora = '';
    assert.equal(settings.preset(), values.full);
});

test('reads each field by the kind of its setting', () => {
    const { form, fields } = formOf(NAMES);
    const settings = new Settings();
    const binding = new SettingsForm(form, settings);
    Object.assign(fields.prompt, { value: 'a dog' });
    Object.assign(fields.seed, { value: '42' });
    fields.lorasOn.checked = false;
    Object.assign(fields.runs, { value: '3' });
    Object.assign(fields.steps, { value: '30' });
    Object.assign(fields.cfg, { value: '5' });
    Object.assign(fields.turboStrength, { value: '0.5' });
    binding.read();
    const { values } = settings;
    assert.deepEqual([values.prompt, values.seed, values.lorasOn, values.runs], ['a dog', 42, false, 3]);
    assert.deepEqual(values.full, { steps: 30, cfg: 5 });
    assert.equal(settings.turboPreset().turboStrength, 0.5);
});

test('counts the runs of the rework tabs apart from the generation', () => {
    const { form, fields } = formOf(NAMES);
    const settings = new Settings();
    const binding = new SettingsForm(form, settings);
    Object.assign(settings.values, { runs: 5, upscaleRuns: 2, tab: 'upscale' });
    assert.equal(binding.runCount(), 2);
    binding.showRuns();
    assert.equal(fields.runs.value, 2);
    settings.values.tab = 'generate';
    assert.equal(binding.runCount(), 5);
});

test('leaves the choice of a list alone when the kept one is gone', () => {
    const { form, fields } = formOf(NAMES);
    const settings = new Settings();
    Object.assign(fields.ratio, { options: [{ value: '1:1' }], value: '1:1' });
    settings.values.ratio = '2:3';
    new SettingsForm(form, settings).write();
    assert.equal(fields.ratio.value, '1:1');
    // Without a Turbo LoRA the switch cannot be used
    assert.equal(fields.turbo.disabled, true);
});
