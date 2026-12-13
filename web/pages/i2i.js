// The img2img tab: a new picture drawn over a ready one.

import { $ } from '../core/dom.js';
import { I2iPipeline } from '../pipelines/rework.js';
import { imageSize, resolution } from '../pipelines/size.js';
import { ReworkPage } from './rework-page.js';
import { runOf } from './run.js';
import { t } from '../i18n/index.js';

// The picture keeps its proportions at the megapixels of the generation, or takes the size
// set there, the middle of it then being used
export function i2iSize(values) {
    const { width, height } = values.i2iImage;
    return values.i2iSize === 'generation' ? imageSize(values) : resolution(`${width}:${height}`, values.megapixels, 16);
}

export const i2iParams = (values) => ({
    run: runOf(values, values.i2iPrompt.trim() || values.prompt),
    image: values.i2iImage.file,
    size: i2iSize(values),
    denoise: values.i2iDenoise,
});

export class I2iPage extends ReworkPage {
    label = t('i2i.run');
    imageKey = 'i2iImage';
    promptKey = 'i2iPrompt';
    pipeline = I2iPipeline;
    params = i2iParams;

    constructor(studio) {
        super(studio, 'i2i', 'tabI2i');
    }

    mount() {
        super.mount();
        this.followPicture();
    }

    refresh() {
        const { image, values } = this;
        $('i2iDenoiseValue').textContent = values.i2iDenoise;
        $('i2iResult').textContent = image ? `${image.width} × ${image.height} → ${i2iSize(values).join(' × ')}` : '';
    }

    async run() {
        if (!this.image) {
            this.studio.status(t('i2i.choosePicture'));
            return;
        }
        await this.rework();
    }

    async take(entry) {
        this.usePrompt(entry.settings.prompt ?? '');
        await super.take(entry);
    }
}
