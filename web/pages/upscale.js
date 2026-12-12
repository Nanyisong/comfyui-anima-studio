// The upscale tab: a larger picture with its details redrawn.

import { $ } from '../core/dom.js';
import { UpscalePipeline } from '../pipelines/rework.js';
import { upscaledSize } from '../pipelines/size.js';
import { ReworkPage } from './rework-page.js';
import { runOf } from './run.js';
import { t } from '../i18n/index.js';

// How a picture is enlarged to `size`; the upscale tab may override what the generation tab says
export const upscalerOf = (values, size) => ({
    size,
    model: values.upscaleModel,
    redraw: values.upscaleRedraw,
    denoise: values.upscaleDenoise,
    steps: values.upscaleStepsOn ? values.upscaleSteps : values.steps,
    prompt: values.upscalePrompt?.trim() ?? '',
});

export const upscaleParams = (values) => ({
    run: runOf(values),
    image: values.upscaleImage.file,
    upscale: upscalerOf(values, upscaledSize(values.upscaleImage, values.upscaleFactor)),
});

export class UpscalePage extends ReworkPage {
    label = t('picture.upscale');
    imageKey = 'upscaleImage';
    promptKey = 'upscalePrompt';
    pipeline = UpscalePipeline;
    params = upscaleParams;

    constructor(studio) {
        super(studio, 'upscale', 'tabUpscale');
    }

    setup({ upscaleModels }) {
        this.studio.fields.upscaleModel.replaceChildren(
            new Option(t('upscale.noModel'), ''),
            ...upscaleModels.map((name) => new Option(name, name)),
        );
    }

    mount() {
        super.mount();
        this.followPicture();
    }

    refresh() {
        const { image, values } = this;
        $('upscaleFactorValue').textContent = values.upscaleFactor;
        $('upscaleSize').textContent = image
            ? `${image.width} × ${image.height} → ${upscaledSize(image, values.upscaleFactor).join(' × ')}`
            : '';
    }

    // Without a redraw nothing depends on the seed, and every run would be the same
    runCount() {
        return this.values.upscaleRedraw ? super.runCount() : 1;
    }

    async run() {
        if (!this.image) {
            this.studio.status(t('upscale.choosePicture'));
            return;
        }
        await this.rework();
    }

    async take(entry) {
        this.usePrompt(entry.settings.prompt ?? '');
        await super.take(entry);
    }
}
