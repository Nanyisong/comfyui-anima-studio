import assert from 'node:assert/strict';
import test from 'node:test';

import './browser.js';
import { referenceOf } from '../web/blocks/reference.js';
import { GenerationPipeline } from '../web/pipelines/generation.js';
import { runOf } from '../web/pages/run.js';

const run = runOf({ model: 'anima.safetensors', loras: [], prompt: 'a cafe', negative: '', seed: 1, steps: 10, cfg: 1, sampler: 'er_sde', scheduler: 'simple' });
const values = { refOn: true, refImage: { file: 'a.png' }, refImage2: null, refModel: 'anima_ref_adapter_v2_r64.safetensors', refStrength: 1, refGuidance: 1 };
const draw = (reference) => new GenerationPipeline({ run, size: [832, 1216], reference, detail: null, upscale: null, control: null }).graph;

test('draws the character of a picture, or of two side by side', () => {
    assert.equal(referenceOf({ ...values, refOn: false }), null);
    assert.equal(referenceOf({ ...values, refImage: null }), null);
    const one = draw(referenceOf(values));
    assert.deepEqual(one.sampler.inputs.model, ['reference', 0]);
    assert.deepEqual([one.reference.inputs.image, one.reference.inputs.ref_guidance], [['reference_image', 0], 1]);
    const two = draw(referenceOf({ ...values, refImage2: { file: 'b.png' } }));
    assert.deepEqual([two.references.class_type, two.reference.inputs.image], ['ImageStitch', ['references', 0]]);
    assert.equal(draw(null).reference, undefined);
});
