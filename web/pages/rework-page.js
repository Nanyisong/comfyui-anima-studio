// A tab that redraws a ready picture, with a prompt of its own.

import { templateOf } from '../data/templates.js';
import { $ } from '../core/dom.js';
import { PicturePage } from './picture-page.js';
import { t } from '../i18n/index.js';

export class ReworkPage extends PicturePage {
    counted = true;
    // The pipeline of the tab, what picks its parameters and the setting of its own prompt
    pipeline;
    params;
    promptKey;

    runCount() {
        return this.studio.form.runCount();
    }

    build(params) {
        return new this.pipeline(params);
    }

    // What a run is remembered with beyond the settings
    marks() {
        return {};
    }

    // The prompts of the tab beyond its own, which may hold templates too
    extraTexts() {
        return [];
    }

    // One run after another over the picture; `extra` goes to the parameters as it is
    async rework(extra) {
        const { studio, values } = this;
        const image = this.image;
        const runs = this.runCount();
        const base = values.seed;
        const own = values[this.promptKey].trim() || values.prompt;
        const problem = studio.templateProblem(own, values.negative, values.detailStyle, ...this.extraTexts());
        if (problem) {
            studio.status(problem);
            return;
        }
        const calledOff = studio.runs.series();
        for (let run = 0; run < runs; run++) {
            const seed = studio.nextSeed(base + run);
            const filled = studio.fill(seed);
            const pipeline = this.build(this.params(studio.runValues(filled, { seed, ...extra })));
            const used = filled[this.promptKey].trim() || filled.prompt;
            // The prompt of a rework is its own, and so is its template
            const template = templateOf({ prompt: own, negative: values.negative }, { prompt: used, negative: filled.negative });
            const snapshot = { ...studio.snapshot(seed, filled), prompt: used, source: image.file, ...this.marks() };
            delete snapshot.template;
            if (!await studio.runs.sendUnless(calledOff, pipeline, { ...snapshot, ...(template && { template }) })) return;
            studio.status(t('queue.queued'));
        }
    }

    // The prompt for redrawing belongs to the picture: a result brings its own,
    // a picture from a file has none
    usePrompt(prompt) {
        this.studio.fields[this.promptKey].value = prompt;
        this.studio.save();
    }

    // For the tabs whose prompt follows the picture taken
    followPicture() {
        $(`${this.id}Take`).addEventListener('click', () => this.usePrompt(this.studio.gallery.current()?.settings.prompt ?? ''));
        $(`${this.id}File`).addEventListener('change', () => this.usePrompt(''));
        $(`${this.id}Drop`).addEventListener('drop', () => this.usePrompt(''));
    }
}
