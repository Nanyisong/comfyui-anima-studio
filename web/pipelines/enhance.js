// A run in which a language model (Qwen or Gemma) writes more of a prompt. TIPO is asked of the server, not queued.

import { request } from '../data/enhance.js';
import { Pipeline } from './pipeline.js';
import { t } from '../i18n/index.js';

export class EnhancePipeline extends Pipeline {
    static kind = t('kind.enhance');

    // One text for each seed, all written by the model loaded once
    constructor({ model, type = 'krea2', idea, length, seeds, ask, standard }) {
        super();
        const reader = this.add('reader', 'CLIPLoader', { clip_name: model, type, device: 'default' });
        seeds.forEach((seed, at) => {
            const nth = at ? at + 1 : '';
            const words = this.add(`words${nth}`, 'TextGenerate', {
                clip: reader,
                prompt: request(idea, length, ask, standard),
                max_length: 400,
                sampling_mode: 'on',
                'sampling_mode.temperature': 0.7,
                'sampling_mode.top_k': 64,
                'sampling_mode.top_p': 0.95,
                'sampling_mode.min_p': 0.05,
                'sampling_mode.repetition_penalty': 1.05,
                'sampling_mode.seed': seed,
                thinking: false,
                use_default_template: true,
            });
            // The page reads the text from this node's result
            this.add(`enhanced${nth}`, 'PreviewAny', { source: words });
        });
    }
}
