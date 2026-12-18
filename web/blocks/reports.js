// What the page is told about its runs: progress, results and trouble.

import { $ } from '../core/dom.js';
import { announce } from '../core/notify.js';
import { SAVE_NODE } from '../pipelines/pipeline.js';
import { imageUrl } from '../comfy/api.js';
import { t } from '../i18n/index.js';

export class RunReports {
    constructor(studio) {
        this.studio = studio;
    }

    // How ComfyUI is to make the previews, false for none. Without the file of the decoder
    // it makes the plain ones
    wantsPreview() {
        const { livePreview, sharpPreview } = this.studio.values;
        return livePreview && (sharpPreview ? 'taesd' : 'auto');
    }

    // Of how many steps one is shown; a field left empty stands for every step
    previewEvery() {
        return Math.max(1, Math.round(this.studio.values.livePreviewEvery) || 1);
    }

    // The tab a run is sent from, whose work area its preview may cover
    tab() {
        return this.studio.values.tab;
    }

    preview(id, picture, { value, max }, from) {
        // ComfyUI may send one at every step; that of the last one would give way at once to the result
        const wanted = value < max && value % this.previewEvery() === 0;
        if (this.studio.values.livePreview && wanted) this.studio.preview?.show(id, picture, from);
    }

    status(text) {
        this.studio.status(text);
    }

    queueChanged() {
        this.studio.queue?.refresh();
    }

    progress(run, id, stage, data) {
        if (!data) {
            this.studio.queue?.progress(id, stage);
            return;
        }
        $('progress').hidden = false;
        $('progress').max = data.max;
        $('progress').value = data.value;
        this.studio.queue?.progress(id, stage, data.value / data.max);
        this.studio.status(`${run.stages?.names[stage] ?? t('nav.generation')}: ${data.value} / ${data.max}`);
    }

    // Gives a finished run to the page it belongs to
    result({ kind, stages, owner, sentFrom, ...snapshot }, history, id) {
        const { outputs } = history;
        $('progress').hidden = true;
        // The preview of a picture of the gallery stays until that picture is on the screen
        const { stencil, canvas, lab, check } = snapshot;
        if (!outputs[SAVE_NODE]?.images?.length || stencil || lab || check) this.studio.preview?.clear();
        // A search for places brings their bounds and a tinted picture, nothing for the history
        // A run of the canvas brings a variant that waits to be kept, nothing for the history
        // A search by words for the canvas brings a mask
        if (snapshot.stencil) {
            this.studio.page('canvas').stencil(snapshot.stencil, outputs[SAVE_NODE]?.images?.[0]);
            return;
        }
        if (snapshot.canvas) {
            this.studio.page('canvas').arrived(snapshot, outputs[SAVE_NODE]?.images?.[0]);
            this.studio.preview?.handOver(null, ['canvasOver', 'canvasWide']);
            this.#ended(history.status, undefined, outputs.inpaint?.sizes);
            return;
        }
        const places = outputs.spots?.spots?.[0];
        if (places) {
            this.studio.page(snapshot.find.canvas ? 'canvas' : 'detail').found(snapshot.find, places, imageUrl(outputs.overlay.images[0]));
            return;
        }
        // A run that describes a picture brings a text instead of pictures
        const text = outputs.caption?.text?.[0];
        if (text !== undefined) this.studio.page('caption').result(text);
        // One node for each variant: enhanced, enhanced2 and so on
        const enhanced = Object.keys(outputs).filter((node) => /^enhanced\d*$/.test(node))
            .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
            .flatMap((node) => outputs[node].text?.slice(0, 1) ?? []);
        if (enhanced.length) this.studio.page('enhance').result(enhanced, snapshot.enhance);
        if (snapshot.lab) this.studio.page('lora').result(snapshot.lab, history);
        else if (snapshot.check) this.studio.page('lists').result(snapshot.check, history);
        else this.#picture(snapshot, history, id);
    }

    // A picture of the gallery has arrived
    #picture(snapshot, { outputs, status }, id) {
        const generate = this.studio.page('generate');
        // After the page has taken the result in, below
        queueMicrotask(() => generate.endless.ended(id, status.status_str === 'success'));
        const [image] = outputs[SAVE_NODE]?.images ?? [];
        if (image) {
            const name = [image.subfolder, image.filename].filter(Boolean).join('/');
            const listed = this.studio.gallery.refresh(name);
            this.studio.preview?.handOver(listed);
            this.studio.stage.result();
            if (snapshot.grid) generate.grid.arrived(snapshot.grid, { name, url: imageUrl(image), settings: snapshot, favorite: false });
        }
        this.#ended(status, outputs.detail?.found?.[0], outputs.inpaint?.sizes);
    }

    // How a run went and how long it was drawn; `found` is how many places the detailer has
    // redrawn, `sizes` in what size the inpaint drew its piece
    #ended(status, found, sizes) {
        if (status.status_str === 'success') {
            const at = (type) => status.messages.find(([each]) => each === type)?.[1]?.timestamp;
            const seconds = ((at('execution_success') - at('execution_start')) / 1000).toFixed(1);
            const timed = (text) => (seconds === 'NaN' ? text : t('reports.took', { text, seconds }));
            if (sizes?.length) {
                this.studio.status(timed(t('reports.inpainted', { size: sizes.join(', ') })));
                return;
            }
            if (found === undefined) {
                this.studio.status(seconds === 'NaN' ? t('reports.done') : t('reports.doneIn', { seconds }));
                return;
            }
            this.studio.status(timed(found ? t('reports.detailed', { count: found }) : t('reports.noSpots')));
        } else {
            const error = status.messages.find(([type]) => type === 'execution_error');
            this.studio.status(error ? t('common.error', { message: error[1].exception_message }) : t('reports.stopped'));
        }
    }

    // A run ComfyUI no longer knows
    lost(id) {
        this.studio.preview?.clear();
        this.studio.page('generate').endless.ended(id, false);
        this.studio.status(t('reports.lost'));
    }

    // The last of the runs of the page is over: told, unless somebody stopped it
    idle(type) {
        if (this.studio.values.notify && !this.studio.page('generate').endless.on && type !== 'execution_interrupted') {
            announce(type === 'execution_error' ? t('reports.failed') : t('reports.queueDone'));
        }
    }

    // Stops the run being drawn and nothing else: the queue and the repeating go on
    async skip(id) {
        this.studio.page('generate').endless.skip(id);
        await this.studio.api.interrupt(id);
        this.studio.queue?.refresh();
    }

    // Takes one run back: out of the queue, or stopped if it is being drawn
    async cancel({ id, active }) {
        if (active) {
            // It stays pending until ComfyUI reports the stop
            await this.studio.api.interrupt(id);
        } else {
            this.studio.page('generate').endless.ended(id, false);
            await this.studio.runs.takeBack([id]);
        }
        this.studio.queue.refresh();
    }

    // Only the runs of this page; generations started elsewhere keep going
    async stop() {
        this.studio.page('generate').endless.stop();
        await this.studio.runs.stopAll();
        $('progress').hidden = true;
        this.studio.preview?.clear();
        this.studio.status(t('reports.stopped'));
    }
}
