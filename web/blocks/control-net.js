// The ControlNet block: the sample picture, how it is prepared and the weights.

import { upload, viewUrl } from '../comfy/api.js';
import { $, fill } from '../core/dom.js';
import { fetchFile } from '../comfy/api.js';
import { depthFileName, depthMap } from '../comfy/depth.js';
import { prepare, shapedMap } from '../data/prepare.js';
import { isVace } from '../pipelines/pipeline.js';
import { imageSize } from '../pipelines/size.js';
import { ImageInput } from './image-input.js';
import { t } from '../i18n/index.js';

// The settings that change what a method makes of the picture
const methodSettings = ({ controlPrepare, controlLow, controlHigh, controlCut, controlBlur, controlDepthSize, controlDepthNorm }) => ({
    lines: [controlLow, controlHigh],
    sketch: [controlLow, controlHigh],
    depth: [controlDepthNorm, controlDepthSize, controlCut, controlBlur],
})[controlPrepare] ?? [];

// How the sample guides a picture, null when it does not
export const controlOf = (values) => (values.controlOn && values.controlImage ? {
    file: values.controlFile || values.controlImage.file,
    model: values.controlModel,
    strength: values.controlStrength,
    start: values.controlStart,
    end: values.controlEnd,
} : null);

export class ControlNetBlock {
    // The control image made ready, kept until something it depends on changes
    #prepared = { key: '', canvas: null };
    // The depth map itself takes a run of ComfyUI, so it is kept while only its settings change
    #depth = { key: '', map: null, done: false };
    // The weights that draw depth maps; empty if there are none
    #depthModel = '';
    // Counts the updates of the preview, so that a late one does not cover a newer one
    #shownTurn = 0;
    #preparing = null;

    constructor(studio) {
        this.studio = studio;
        this.input = null;
    }

    setup({ controlWeights, depthModel }) {
        const { fields, values } = this.studio;
        fill(fields.controlModel, controlWeights, values.controlModel);
        if (!controlWeights.length) {
            fields.controlOn.disabled = true;
            $('controlStatus').textContent = t('control.missing');
            $('controlStatus').hidden = false;
        }
        this.#depthModel = depthModel;
        fields.controlPrepare.querySelector('[value="depth"]').disabled = !depthModel;
    }

    mount() {
        const { studio } = this;
        const { fields, values } = studio;
        this.input = new ImageInput('control', {
            currentResult: () => studio.currentResult(),
            get: () => values.controlImage,
            set: (image) => {
                values.controlImage = image;
                // Choosing a picture means wanting to use it
                if (image && !fields.controlOn.disabled) fields.controlOn.checked = true;
                studio.save();
            },
            onError: (text) => studio.status(text),
        });
        // Depth and Canny weights want their own maps; the others were not trained on depth
        fields.controlModel.addEventListener('input', () => this.#suitMethod());
    }

    // Takes a picture of the gallery as the sample and shows the block
    async take(url) {
        $('controlBlock').open = true;
        await this.input.takeUrl(url);
        $('controlBlock').scrollIntoView({ block: 'nearest' });
    }

    #suitMethod() {
        const { fields } = this.studio;
        const vace = isVace(fields.controlModel.value) ? fields.controlModel.value : '';
        if (this.#depthModel && /depth/i.test(vace)) {
            fields.controlPrepare.value = 'depth';
        } else if (/canny/i.test(vace)) {
            // As close as it gets to the OpenCV edges (100, 200) these weights learnt from
            fields.controlPrepare.value = 'lines';
            fields.controlLow.value = 0.04;
            fields.controlHigh.value = 0.1;
        } else if (fields.controlPrepare.value === 'depth') {
            fields.controlPrepare.value = 'gray';
        }
    }

    // The block as the settings have it now
    refresh() {
        const { values } = this.studio;
        $('controlDepthMap').hidden = values.controlPrepare !== 'depth';
        $('controlVaceNote').hidden = !isVace(values.controlModel);
        $('controlEdges').hidden = !['lines', 'sketch'].includes(values.controlPrepare);
        $('controlDepth').hidden = values.controlPrepare !== 'depth';
        $('controlCutValue').textContent = values.controlCut || t('common.none');
        $('controlBlurValue').textContent = values.controlBlur ? `${values.controlBlur} px` : t('common.none');
        this.#showPrepared();
    }

    // The sample prepared at `size`; depth maps are drawn by ComfyUI and kept by name
    async #prepare(file, method, size, low, high, how) {
        const blob = await fetchFile(viewUrl(file));
        if (!blob) throw new Error(t('control.sampleGone'));
        const name = how && depthFileName(file.split('/').pop(), ...size, how);
        return prepare(blob, method, size, low, high, (canvas) => depthMap(this.studio.api, canvas, how, name));
    }

    #depthOf(file, size) {
        const { values } = this.studio;
        const how = { model: this.#depthModel, resolution: values.controlDepthSize, normalization: values.controlDepthNorm };
        const key = [file, ...size, how.resolution, how.normalization].join('|');
        if (key !== this.#depth.key) {
            const entry = { key, map: this.#prepare(file, 'depth', size, 0, 0, how), done: false };
            // A failed one is tried again next time
            entry.map.then(() => { entry.done = true; }, () => { entry.key = ''; });
            this.#depth = entry;
        }
        return this.#depth.map;
    }

    #canvas() {
        const { values } = this.studio;
        const { controlImage: image, controlPrepare: method, controlLow: low, controlHigh: high } = values;
        if (!image || method === 'none' || !values.controlOn) return Promise.resolve(null);
        const size = imageSize(values);
        const key = [image.file, method, ...size, ...methodSettings(values)].join('|');
        if (key !== this.#prepared.key) {
            const canvas = method === 'depth'
                ? this.#depthOf(image.file, size).then((map) => shapedMap(map, values.controlCut, values.controlBlur))
                : this.#prepare(image.file, method, size, low, high);
            const entry = { key, canvas };
            canvas.catch(() => { entry.key = ''; });
            this.#prepared = entry;
        }
        return this.#prepared.canvas;
    }

    // Waits a moment: typing a number changes the settings several times
    #showPrepared() {
        clearTimeout(this.#preparing);
        this.#preparing = setTimeout(async () => {
            const turn = ++this.#shownTurn;
            try {
                const pending = this.#canvas();
                // A depth map takes a run of ComfyUI, which may have to wait in the queue
                const waiting = this.studio.values.controlPrepare === 'depth' && !this.#depth.done;
                $('controlCaption').textContent = waiting ? t('control.depthBuilding') : t('control.caption');
                if (waiting) $('controlResult').hidden = false;
                const canvas = await pending;
                // The settings moved on while this one was being made
                if (turn !== this.#shownTurn) return;
                $('controlCaption').textContent = t('control.caption');
                $('controlResult').hidden = !canvas;
                if (!canvas) return;
                const shown = $('controlPrepared');
                Object.assign(shown, { width: canvas.width, height: canvas.height });
                shown.getContext('2d').drawImage(canvas, 0, 0);
            } catch (error) {
                $('controlResult').hidden = true;
                this.studio.status(t('control.prepareFailed', { error: error.message }));
            }
        }, 200);
    }

    // Uploads the prepared image for LoadImage; null if the picture goes as it is
    async file() {
        const { values } = this.studio;
        const canvas = values.controlOn ? await this.#canvas() : null;
        if (!canvas) return null;
        const source = values.controlImage.file.split('/').pop().replace(/\.[^.]+$/, '');
        const parts = [source, values.controlPrepare, `${canvas.width}x${canvas.height}`, ...methodSettings(values)];
        const name = `control-${parts.join('-')}.png`;
        return (await upload(await new Promise((done) => canvas.toBlob(done)), name)).file;
    }
}
