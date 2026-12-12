// The tab that makes a prompt from a picture.

import { $ } from '../core/dom.js';
import { appendPrompt, replacePrompt } from '../data/prompt.js';
import { CaptionPipeline } from '../pipelines/caption.js';
import { PicturePage } from './picture-page.js';
import { t } from '../i18n/index.js';

export const captionParams = (values) => ({
    image: values.captionImage.file,
    mode: values.captionMode,
    tagger: values.tagger,
    threshold: values.captionThreshold,
    describer: values.describer,
});

export class CaptionPage extends PicturePage {
    label = t('caption.label');
    imageKey = 'captionImage';

    constructor(studio) {
        super(studio, 'caption', 'tabCaption');
    }

    setup({ tagger, describer }) {
        const missing = [
            !tagger && t('caption.noTags'),
            !describer && t('caption.noText'),
        ].filter(Boolean).join(' ');
        $('captionStatus').textContent = missing;
        $('captionStatus').hidden = !missing;
    }

    mount() {
        super.mount();
        const { studio } = this;
        const { fields } = studio;
        for (const [button, change] of [['captionReplace', replacePrompt], ['captionAppend', appendPrompt]]) {
            $(button).addEventListener('click', () => {
                if (!fields.captionResult.value.trim()) return;
                studio.setPrompts({ prompt: change(fields.prompt.value, fields.captionResult.value) });
            });
        }
    }

    refresh() {
        $('captionThresholdField').hidden = this.values.captionMode !== 'tags';
    }

    // The text a finished run has brought
    result(text) {
        this.studio.fields.captionResult.value = text.trim();
        this.studio.save();
    }

    async run() {
        const { studio, values } = this;
        const { tagger, describer } = studio.capabilities;
        const problem = (!(values.captionMode === 'tags' ? tagger : describer) && t('caption.unavailable'))
            || (!this.image && t('image.choosePicture'));
        if (problem) {
            studio.status(problem);
            return;
        }
        const pipeline = new CaptionPipeline(captionParams({ ...values, tagger, describer }));
        if (await studio.runs.send(pipeline, {})) studio.status(t('queue.queued'));
    }
}
