// The character reference of the generation: a picture of a character, or two of two,
// that the adapter of ComfyUI-Anima-Ref-Adapter draws into new scenes.

import { $ } from '../core/dom.js';
import { ImageInput } from './image-input.js';
import { t } from '../i18n/index.js';

// What the pipeline takes of the reference, null when it does not work
export const referenceOf = (values) => (values.refOn && values.refImage && values.refModel ? {
    files: [values.refImage, values.refImage2].filter(Boolean).map((image) => image.file),
    model: values.refModel,
    strength: values.refStrength,
    guidance: values.refGuidance,
} : null);

export class ReferenceBlock {
    inputs = [];

    constructor(studio) {
        this.studio = studio;
    }

    // Without the nodes and their weights the block is not there at all
    setup({ refWeights }) {
        const { fields, values } = this.studio;
        values.refModel = refWeights;
        if (refWeights) return;
        values.refOn = false;
        fields.refOn.disabled = true;
        $('referenceBlock').classList.add('missing');
    }

    mount() {
        const { studio } = this;
        const { fields, values } = studio;
        this.inputs = [['ref', 'refImage'], ['ref2', 'refImage2']].map(([prefix, key]) => new ImageInput(prefix, {
            currentResult: () => studio.currentResult(),
            get: () => values[key],
            set: (image) => {
                values[key] = image;
                // Choosing a picture means wanting to use it
                if (image && key === 'refImage' && !fields.refOn.disabled) fields.refOn.checked = true;
                studio.save();
            },
            onError: (text) => studio.status(text),
        }));
    }

    // A picture of the gallery becomes the character and the block is shown
    async take(url) {
        await this.inputs[0].takeUrl(url);
        $('referenceBlock').open = true;
        $('referenceBlock').scrollIntoView({ block: 'nearest' });
    }

    show() {
        for (const input of this.inputs) input.show();
    }

    refresh() {
        const { values } = this.studio;
        $('refNote').textContent = values.refImage ? '' : t('control.noSample');
        $('refStrengthValue').textContent = values.refStrength;
        $('refGuidanceValue').textContent = values.refGuidance;
    }
}
