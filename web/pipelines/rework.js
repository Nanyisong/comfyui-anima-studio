// Runs over a ready picture: upscale, the detailer and its search, inpaint.

import { Pipeline } from './pipeline.js';
import { t } from '../i18n/index.js';

export class UpscalePipeline extends Pipeline {
    static kind = t('nav.upscale');
    static stagePlan = [[t('stage.enlarge'), ['enlarged', 'scaled']], [t('stage.redraw'), ['encoded', 'sampler', 'decode']]];

    constructor({ run, image, upscale }) {
        super();
        const source = this.add('source', 'LoadImage', { image });
        // Without a redraw no model is loaded at all
        this.save(this.enlarge(source, upscale, run, () => this.modelChain(run, upscale.prompt || run.prompt)), 'AnimaStudio_upscale');
    }
}

// Finds the places on a picture and redraws each of them in a large size
export class DetailPipeline extends Pipeline {
    static kind = t('nav.detail');
    static stagePlan = [[t('stage.find'), ['find']], [t('stage.redraw'), ['detail']]];

    // `spots` is what was said about the places found on this very picture, null if nothing
    constructor({ run, image, detail, spots }) {
        super();
        const { model, clip } = this.modelChain(run, run.prompt);
        const source = this.add('source', 'LoadImage', { image });
        const masks = this.findPlaces(source, detail);
        const pixels = this.redrawPlaces('detail', run, { image: source, masks, model, denoise: detail.denoise, steps: detail.steps },
            spots ? { clip, spots: JSON.stringify(spots) } : {});
        this.save(pixels, 'AnimaStudio_detail');
    }
}

// Redraws what was painted over, the same way the detailer redraws what it found
export class InpaintPipeline extends Pipeline {
    static kind = t('nav.inpaint');

    constructor({ run, image, mask, denoise, context, weights }) {
        super();
        const { model } = this.modelChain(run, run.prompt);
        const source = this.add('source', 'LoadImage', { image });
        const painted = this.add('painted', 'LoadImage', { image: mask });
        const masks = this.add('mask', 'ImageToMask', { image: painted, channel: 'red' });
        const pixels = this.redrawPlaces('inpaint', run, { image: source, masks, model, denoise }, { context, inpaint_weights: weights });
        this.save(pixels, 'AnimaStudio_inpaint');
    }
}

// Only finds the places, to show them before anything is redrawn
export class FindPipeline extends Pipeline {
    static kind = t('stage.find');

    constructor({ image, detail }) {
        super();
        const source = this.add('source', 'LoadImage', { image });
        const masks = this.findPlaces(source, detail);
        const spots = this.add('spots', 'AnimaStudioSpots', { image: source, masks });
        this.add('overlay', 'PreviewImage', { images: spots });
    }
}
