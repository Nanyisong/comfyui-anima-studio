// A new picture: ControlNet, the detailer and an upscale are added when asked for.

import { isVace, Pipeline } from './pipeline.js';
import { t } from '../i18n/index.js';

export class GenerationPipeline extends Pipeline {
    static kind = t('nav.generation');
    static stagePlan = [
        [t('nav.generation'), ['sampler', 'decode']],
        [t('nav.detail'), ['find', 'detail']],
        [t('nav.upscale'), ['enlarged', 'scaled', 'upscale_encoded', 'upscale_sampler', 'upscale_decode']],
    ];

    constructor({ run, size, control, detail, upscale }) {
        super();
        const [width, height] = size;
        const chain = this.modelChain(run, run.prompt);
        const latent = this.add('latent', 'EmptyLatentImage', { width, height, batch_size: 1 });
        const guided = control ? this.#guide(control, size, chain) : chain;
        const sampled = this.sample('sampler', run, { ...guided, latent }, 1);
        let pixels = this.add('decode', 'VAEDecode', { samples: sampled, vae: chain.vae });
        // The detailer and the upscale redraw pieces, which the control image of the
        // whole picture would not fit
        if (detail) pixels = this.#detail(run, detail, chain, pixels);
        if (upscale) pixels = this.#upscale(run, upscale, chain, pixels);
        this.save(pixels, 'AnimaStudio');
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

    #detail(run, detail, { model, clip }, image) {
        const masks = this.findPlaces(image, detail);
        const pixels = this.redrawPlaces('detail', run, { image, masks, model, denoise: detail.denoise, steps: detail.steps });
        // With a style of its own the places get their own text
        if (detail.text) {
            const positive = this.add('detail_positive', 'CLIPTextEncode', { clip, text: detail.text });
            this.graph.detail.inputs.positive = positive;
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
