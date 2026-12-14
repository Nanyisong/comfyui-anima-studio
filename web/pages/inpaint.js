// The inpaint tab: what is painted over is redrawn.

import { initPaint } from '../blocks/paint.js';
import { upload, viewUrl } from '../comfy/api.js';
import { $ } from '../core/dom.js';
import { replacePrompt } from '../data/prompt.js';
import { InpaintPipeline } from '../pipelines/rework.js';
import { styled } from './detail.js';
import { ReworkPage } from './rework-page.js';
import { runOf } from './run.js';
import { t } from '../i18n/index.js';

export function inpaintParams(values) {
    const own = values.inpaintPrompt.trim();
    const common = own ? replacePrompt(values.prompt, own) : values.prompt;
    return {
        run: runOf(values, styled(values, common)),
        // A sketch is painted into the picture before it is redrawn
        image: values.inpaintSketch || values.inpaintImage.file,
        mask: values.inpaintMask,
        denoise: values.inpaintDenoise,
        context: values.inpaintContext,
        whole: values.inpaintWhole,
        size: values.inpaintSize,
        weights: values.inpaintGuide ? values.inpaintWeights : '',
    };
}

export class InpaintPage extends ReworkPage {
    label = t('inpaint.label');
    imageKey = 'inpaintImage';
    promptKey = 'inpaintPrompt';
    pipeline = InpaintPipeline;
    params = inpaintParams;
    #paint = null;
    // The LLLite weights that fit a repainted place into its surroundings; empty if there are none
    #weights = '';

    constructor(studio) {
        super(studio, 'inpaint', 'tabInpaint');
    }

    // With the whole picture in sight there are no surroundings to set
    refresh() {
        const { inpaintContext, inpaintWhole } = this.studio.fields;
        inpaintContext.disabled = inpaintWhole.checked;
    }

    setup({ inpaintWeights, hasStudioNode, hasRedrawOptions }) {
        const { fields } = this.studio;
        // A ComfyUI not restarted since an update would pass over these without a word
        if (hasStudioNode && !hasRedrawOptions) {
            fields.inpaintWhole.disabled = fields.inpaintSize.disabled = true;
            fields.inpaintWhole.checked = false;
            for (const hint of document.querySelectorAll('.redraw-restart')) hint.hidden = false;
        }
        this.#weights = inpaintWeights;
        if (!inpaintWeights) {
            fields.inpaintGuide.disabled = true;
            fields.inpaintGuide.checked = false;
        }
        // Without the node of the studio there is nothing to redraw with
        if (!hasStudioNode) {
            $('inpaintStatus').textContent = t('inpaint.needsNode');
            $('inpaintStatus').hidden = false;
        }
    }

    mount() {
        const { studio, values } = this;
        const { fields } = studio;
        this.#paint = initPaint({
            area: $('paint'),
            stage: $('paintStage'),
            view: $('paintView'),
            fit: $('paintFit'),
            alpha: fields.inpaintAlpha,
            softness: fields.inpaintSoft,
            picture: $('paintPicture'),
            canvas: $('paintCanvas'),
            sketch: $('paintSketch'),
            color: fields.inpaintColor,
            // The radio of the colour: checked while sketching
            sketching: document.querySelector('[name=inpaintMode][value=color]'),
            picker: $('paintPicker'),
            cursor: $('paintCursor'),
            brush: fields.inpaintBrush,
            eraser: $('paintEraser'),
            undo: $('paintUndo'),
            clear: $('paintClear'),
            getImage: () => values.inpaintImage,
            getUrl: viewUrl,
            getStrokes: () => values.inpaintStrokes,
            isShown: () => values.tab === 'inpaint',
            onChange: () => studio.settings.store(),
        });
        super.mount();
        // The brush stands beside the picture, outside the form that saves the rest
        for (const tool of document.querySelectorAll('#paintTools [form]')) {
            tool.addEventListener('input', () => {
                for (const name of ['inpaintBrush', 'inpaintAlpha', 'inpaintSoft']) values[name] = Number(fields[name].value);
                values.inpaintColor = fields.inpaintColor.value;
                values.inpaintMode = fields.inpaintMode.value;
                studio.settings.store();
            });
        }
    }

    pictureChanged(image) {
        // The strokes belong to the picture they were painted on
        if (image?.file !== this.image?.file) this.values.inpaintStrokes.length = 0;
        super.pictureChanged(image);
        this.studio.stage.work();
        this.#paint.render();
    }

    tabChanged() {
        this.#paint.render();
    }

    async run() {
        const { studio } = this;
        if (!this.image) {
            studio.status(t('inpaint.choosePicture'));
            return;
        }
        let mask;
        let sketch = '';
        try {
            const painted = await this.#paint.mask();
            if (!painted) {
                studio.status(t('inpaint.paintFirst'));
                return;
            }
            mask = (await upload(painted, 'inpaint-mask.png')).file;
            const sketched = await this.#paint.sketched();
            if (sketched) sketch = (await upload(sketched, 'inpaint-sketch.png')).file;
        } catch (error) {
            studio.status(t('inpaint.maskFailed', { error: error.message }));
            return;
        }
        await this.rework({ inpaintMask: mask, inpaintSketch: sketch, inpaintWeights: this.#weights });
    }
}
