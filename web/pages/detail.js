// The detailer tab: places found on a picture, each redrawn in a large size.

import { carryOver, initSpots } from '../blocks/spots.js';
import { $ } from '../core/dom.js';
import { appendPrompt, replacePrompt } from '../data/prompt.js';
import { DetailPipeline, FindPipeline } from '../pipelines/rework.js';
import { ReworkPage } from './rework-page.js';
import { runOf } from './run.js';
import { t } from '../i18n/index.js';

// How many places of each kind the detailer takes at most
const PLACES = 6;

// What the detector is asked to find: "face:6, hand:6"
// The detector takes one object of a word unless told how many; a number the words
// bring of their own is kept
export const counted = (words, most) => words.split(',')
    .map((word) => word.trim())
    .filter(Boolean)
    .map((word) => (/:\s*\d+$/.test(word) ? word : `${word}:${most}`))
    .join(', ');

export const detailTargets = ({ detailFace, detailHand, detailOwn }) =>
    counted([detailFace && 'face', detailHand && 'hand', detailOwn].filter(Boolean).join(','), PLACES);

// The detailer's own words, such as a style, go before the text of every place
export const styled = ({ detailStyle }, text) => (detailStyle?.trim() ? appendPrompt(detailStyle, text) : text);

const detectorOf = (values) => ({ finder: values.finder, targets: detailTargets(values), threshold: values.detailThreshold });

// How the places are found and redrawn; the detailer may have steps of its own
export const detailerOf = (values) => ({
    ...detectorOf(values),
    denoise: values.detailDenoise,
    steps: values.detailStepsOn ? values.detailSteps : values.steps,
});

export function detailParams(values) {
    const common = values.detailPrompt.trim() || values.prompt;
    const found = values.detailFound;
    return {
        run: runOf(values, styled(values, common)),
        image: values.detailImage.file,
        detail: detailerOf(values),
        spots: found?.file !== values.detailImage.file ? null : found.spots.map(({ box, prompt, skip, denoise }) => ({
            box,
            prompt: prompt.trim() && styled(values, replacePrompt(common, prompt)),
            skip,
            // Empty leaves the strength of the whole detailer
            ...(Number(denoise) > 0 && { denoise: Math.min(1, Number(denoise)) }),
        })),
    };
}

export const findParams = (values) => ({ image: values.detailImage.file, detail: detectorOf(values) });

export class DetailPage extends ReworkPage {
    label = t('detail.label');
    imageKey = 'detailImage';
    promptKey = 'detailPrompt';
    pipeline = DetailPipeline;
    params = detailParams;
    #spots = null;

    constructor(studio) {
        super(studio, 'detail', 'tabDetail');
    }

    setup({ finder, hasStudioNode }) {
        if (finder) return;
        $('detailStatus').textContent = hasStudioNode
            ? t('detail.noSam')
            : t('detail.noNode');
        $('detailStatus').hidden = false;
        this.studio.fields.autoDetail.disabled = true;
    }

    mount() {
        super.mount();
        this.followPicture();
        this.#spots = initSpots({
            view: $('spotsView'),
            picture: $('spotsPicture'),
            list: $('spotsList'),
            getFound: () => this.values.detailFound,
            onChange: () => this.studio.settings.store(),
            onLost: () => {
                // The prompts stay for the next search
                $('spotsView').hidden = true;
            },
        });
        this.#spots.render();
        this.refresh();
        $('detailFind').addEventListener('click', () => this.find());
    }

    pictureChanged(image) {
        const { values } = this;
        values.detailImage = image;
        // The places belong to the picture they were found on
        if (values.detailFound && values.detailFound.file !== image?.file) {
            values.detailFound = null;
            this.#spots.render();
        }
        this.studio.stage.work();
        this.studio.save();
    }

    // The places found stay on screen when what to look for changes, with a word about it
    refresh() {
        const found = this.values.detailFound;
        $('detailStale').hidden = !found
            || (found.targets === detailTargets(this.values) && found.threshold === this.values.detailThreshold);
    }

    // Why the picture cannot be searched, null if it can
    #problem() {
        return (!this.studio.capabilities.finder && t('detail.unavailable'))
            || (!this.image && t('detail.choosePicture'))
            || (!detailTargets(this.values) && t('detail.chooseTargets'))
            || null;
    }

    async find() {
        const { studio, values } = this;
        studio.save();
        const problem = this.#problem();
        if (problem) {
            studio.status(problem);
            return;
        }
        const search = { file: this.image.file, targets: detailTargets(values), threshold: values.detailThreshold };
        const pipeline = new FindPipeline(findParams(studio.runValues(values)));
        if (await studio.runs.send(pipeline, { find: search })) studio.status(t('detail.finding'));
    }

    // The bounds a search has brought and the picture tinted by them
    found(search, { width, height, boxes }, overlay) {
        const { values } = this;
        // The picture may have been swapped while the search ran
        if (this.image?.file !== search.file) return;
        const before = values.detailFound?.file === search.file ? values.detailFound.spots : [];
        values.detailFound = boxes.length
            ? { ...search, width, height, overlay, spots: carryOver(boxes, before) }
            : null;
        this.studio.settings.store();
        this.#spots.render();
        this.refresh();
        this.studio.stage.work();
        this.studio.status(boxes.length
            ? t('detail.found', { count: boxes.length })
            : t('detail.nothing'));
    }

    extraTexts() {
        return this.values.detailFound?.spots.map((spot) => spot.prompt) ?? [];
    }

    async run() {
        const problem = this.#problem()
            || (this.values.detailFound?.spots.every((spot) => spot.skip) && t('detail.allSkipped'));
        if (problem) {
            this.studio.status(problem);
            return;
        }
        await this.rework();
    }

    async take(entry) {
        this.usePrompt(entry.settings.prompt ?? '');
        await super.take(entry);
    }
}
