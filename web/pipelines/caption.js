// Runs that make something out of a picture for the page itself: a prompt or a depth map.

import { Pipeline } from './pipeline.js';
import { t } from '../i18n/index.js';

const DESCRIBE = 'Describe this anime picture as an image generation prompt in English: who is there, '
    + 'appearance, clothes, pose, background, lighting, composition. One paragraph, no introduction.';

// Turns a picture into a prompt: booru tags from a tagger, or sentences from a vision model
export class CaptionPipeline extends Pipeline {
    static kind = t('kind.caption');

    constructor({ image, mode, tagger, threshold, describer }) {
        super();
        const source = this.add('source', 'LoadImage', { image });
        let words;
        if (mode === 'tags') {
            words = this.add('words', 'AnimaStudioTagger', { image: source, model: tagger, threshold, character_threshold: 0.85 });
        } else {
            const reader = this.add('reader', 'CLIPLoader', { clip_name: describer, type: 'krea2', device: 'default' });
            words = this.add('words', 'TextGenerate', {
                clip: reader,
                image: source,
                prompt: DESCRIBE,
                max_length: 400,
                sampling_mode: 'off',
                thinking: false,
                use_default_template: true,
            });
        }
        // The page reads the text from this node's result
        this.add('caption', 'PreviewAny', { source: words });
    }
}

// The depth map of a picture, near things light, shown as a temporary image
export class DepthPipeline extends Pipeline {
    constructor({ image, model, resolution, normalization }) {
        super();
        const source = this.add('source', 'LoadImage', { image });
        const depth = this.add('depth_model', 'LoadDA3Model', { model_name: model, weight_dtype: 'default' });
        const geometry = this.add('geometry', 'DA3Inference', {
            da3_model: depth, image: source, resolution, resize_method: 'upper_bound_resize', mode: 'mono',
        });
        const rendered = this.add('render', 'DA3Render', {
            da3_geometry: geometry, output: 'depth', 'output.normalization': normalization, 'output.apply_sky_clip': false,
        });
        this.add('show', 'PreviewImage', { images: rendered });
    }
}
