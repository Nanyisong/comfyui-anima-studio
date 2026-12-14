// A new picture: ControlNet, the detailer and an upscale are added when asked for.

import { appendPrompt } from '../data/prompt.js';
import { isVace, Pipeline } from './pipeline.js';
import { t } from '../i18n/index.js';

export class GenerationPipeline extends Pipeline {
    static kind = t('nav.generation');
    static stagePlan = [
        [t('nav.generation'), ['sampler', 'decode']],
        [t('nav.detail'), ['find', 'detail']],
        [t('nav.upscale'), ['enlarged', 'scaled', 'upscale_encoded', 'upscale_sampler', 'upscale_decode']],
    ];

    constructor({ run, size, regions, softBorders, closeContact, control, reference, detail, upscale }) {
        super();
        const [width, height] = size;
        const chain = this.modelChain(run, run.prompt);
        const latent = this.add('latent', 'EmptyLatentImage', { width, height, batch_size: 1 });
        // The reference is of the whole picture: the detailer and the upscale go without it
        const drawn = reference ? { ...chain, model: this.#reference(reference, chain) } : chain;
        // With regions the sampler reads the prompt their node has composed
        const texts = { prompt: run.prompt, soft_borders: softBorders, close_contact: closeContact };
        const placed = regions && this.#place(regions, size, texts, drawn);
        const drawing = placed ? { ...drawn, ...placed } : drawn;
        const guided = control ? this.#guide(control, size, drawing) : drawing;
        const sampled = this.sample('sampler', run, { ...guided, latent }, 1);
        let pixels = this.add('decode', 'VAEDecode', { samples: sampled, vae: chain.vae });
        // The detailer and the upscale redraw pieces, which the control image of the
        // whole picture would not fit
        if (detail) pixels = this.#detail(run, detail, chain, pixels, regions);
        if (upscale) {
            // The upscale redraws the whole picture, in its regions too unless it has a
            // text of its own
            const regional = placed && !upscale.prompt
                && (reference ? this.#place(regions, size, texts, chain, 'upscale_regions') : placed);
            pixels = this.#upscale(run, upscale, regional ? { ...chain, ...regional } : chain, pixels);
        }
        this.save(pixels, 'AnimaStudio');
    }

    // The model and prompt that draw in each rectangle what is written for it
    #place(blocks, [width, height], texts, { model, clip }, id = 'regions') {
        const canvas = this.add('canvas_mask', 'SolidMask', { value: 0, width, height });
        const inputs = {};
        blocks.forEach(({ x, y, w, h, text }, index) => {
            const number = index + 1;
            const source = this.add(`region_box_${number}`, 'SolidMask', { value: 1, width: Math.round(w * width), height: Math.round(h * height) });
            inputs[`mask_${number}`] = this.add(`region_mask_${number}`, 'MaskComposite', {
                destination: canvas, source, x: Math.round(x * width), y: Math.round(y * height), operation: 'add',
            });
            inputs[`text_${number}`] = text;
        });
        const placed = this.add(id, 'AnimaStudioRegions', { model, clip, ...texts, ...inputs });
        return { model: placed, positive: [placed[0], 1] };
    }

    // The model that sees the reference
    #reference({ kind, files: [first, second], model: weights, strength, guidance, fidelity }, { model, clip, vae }) {
        // SnapRef takes the files themselves, one for each character
        if (kind === 'snapref') {
            return this.add('reference', 'SnapRefSimple', {
                model, clip, vae, adapter: weights, reference: first, mode: 'Character & Style', strength, fidelity,
                ...(second && { reference_2: second, strength_2: strength, two_characters: true }),
            });
        }
        if (kind === 'roleref') {
            const image = this.add('reference_image', 'LoadImage', { image: first });
            return this.add('reference', 'AnimaRoleRefKVApply', {
                model, vae, image, adapter: weights, strength, inject: 'cond only', ref_megapixels: 0.5625, sigma: 'auto', backend: 'native',
            });
        }
        // The adapter reads two characters off one picture, side by side
        let image = this.add('reference_image', 'LoadImage', { image: first });
        if (second) {
            const other = this.add('reference_image_2', 'LoadImage', { image: second });
            image = this.add('references', 'ImageStitch', {
                image1: image, image2: other, direction: 'right', match_image_size: true, spacing_width: 0, spacing_color: 'white',
            });
        }
        return this.add('reference', 'AnimaRefAdapter', {
            model, vae, image, lora_name: weights, strength, ref_guidance: guidance, correction: 'apg',
        });
    }

    // The model and texts of the sampler with the control image on them
    #guide({ file, model: weights, strength, start, end }, [width, height], { model, positive, negative, vae }) {
        // Greys or lines made of the picture are a file of their own
        const loaded = this.add('control_image', 'LoadImage', { image: file });
        const image = this.add('control_scaled', 'ImageScale', {
            image: loaded,
            upscale_method: 'lanczos',
            width,
            height,
            // The control node would stretch a picture of other proportions
            crop: 'center',
        });
        // VACE weights are a ControlNet of the usual kind: they change the conditioning, not the model
        if (isVace(weights)) {
            const net = this.add('control_net', 'ACN_ControlNetLoaderAdvanced', { cnet: weights });
            this.add('control', 'ControlNetApplyAdvanced', {
                positive, negative, control_net: net, image, strength, start_percent: start, end_percent: end, vae,
            });
            return { model, positive: ['control', 0], negative: ['control', 1] };
        }
        const patched = this.add('control', 'AnimaLLLiteApply_sdscripts', {
            model, lllite_name: weights, image, strength, start_percent: start, end_percent: end, preserve_wrapper: true,
        });
        return { model: patched, positive, negative };
    }

    // A place inside a region is redrawn with the text of that region and no other, the
    // rest with the common text
    #detail(run, detail, { model, clip, positive }, image, regions) {
        const masks = this.findPlaces(image, detail);
        const pixels = this.redrawPlaces('detail', run, { image, masks, model, denoise: detail.denoise, steps: detail.steps });
        this.graph.detail.inputs.positive = positive;
        // With a style of its own the places get their own text
        if (detail.text) {
            this.graph.detail.inputs.positive = this.add('detail_positive', 'CLIPTextEncode', { clip, text: detail.text });
        }
        if (regions) {
            const common = detail.text || run.prompt;
            Object.assign(this.graph.detail.inputs, {
                clip,
                regions: JSON.stringify(regions.map(({ x, y, w, h, text }) => ({ x, y, w, h, prompt: appendPrompt(common, text) }))),
            });
        }
        return pixels;
    }

    #upscale(run, upscale, { model, clip, positive, negative }, pixels) {
        return this.enlarge(pixels, upscale, run, () => ({
            model,
            positive: upscale.prompt ? this.add('upscale_positive', 'CLIPTextEncode', { clip, text: upscale.prompt }) : positive,
            negative,
        }), 'upscale_');
    }
}
