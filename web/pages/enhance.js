// The tab that writes more of a prompt, for the user to look over and take.

import { enhancerServer } from '../comfy/enhancer.js';
import { $, element } from '../core/dom.js';
import { ASKS, enlarged, ideaOf, partsOfLlm, ratingOf } from '../data/enhance.js';
import { EnhancePipeline } from '../pipelines/enhance.js';
import { Page } from './page.js';
import { t } from '../i18n/index.js';

// The variants one press may ask for
const MOST = 10;

// The component that brings each engine, and what ComfyUI offers of it
const ENGINES = {
    tipo: { component: 'tipo', found: 'enhancer' },
    qwen: { component: 'describer', found: 'describer', type: 'krea2', asks: 'enhanceAsk' },
    gemma: { component: 'gemma', found: 'gemma', type: 'stable_diffusion', asks: 'enhanceAskGemma' },
};

export class EnhancePage extends Page {
    label = t('enhance.label');

    constructor(studio) {
        super(studio, 'enhance', 'tabEnhance');
    }

    // A second press while TIPO writes would ask twice
    #writing = false;
    // What the last press has brought, to choose from: [{ whole, added }]
    #variants = [];

    setup({ hasEnhancer }) {
        this.hasEnhancer = hasEnhancer;
    }

    #engine() {
        return ENGINES[this.values.enhanceEngine] ? this.values.enhanceEngine : 'tipo';
    }

    // Whether TIPO can be asked
    get ready() {
        return Boolean(this.studio.capabilities.enhancer && this.hasEnhancer);
    }

    // What TIPO adds to `source`, told what the fields of the tab say
    #ask(source, seed) {
        const { values } = this;
        return enhancerServer.write({
            model: this.studio.capabilities.enhancer,
            idea: ideaOf(source),
            length: values.enhanceLength,
            sentences: values.enhanceWhat !== 'tags', seed,
            rating: values.enhanceRating || ratingOf(source),
            quality: values.enhanceQuality, artist: values.enhanceArtist,
            characters: values.enhanceCharacter, copyrights: values.enhanceSeries,
        });
    }

    // The prompt of one generation with what TIPO adds to it; the same seed adds the same
    async enlargedPrompt(prompt, seed) {
        if (!ideaOf(prompt)) return prompt;
        const { enhanceWhat: what } = this.values;
        return enlarged(prompt, await this.#ask(prompt, seed), what);
    }

    mount() {
        const { studio } = this;
        const { fields } = studio;
        $('enhanceTake').addEventListener('click', () => {
            fields.enhancePrompt.value = fields.prompt.value;
            studio.save();
        });
        $('enhanceUse').addEventListener('click', () => {
            if (fields.enhanceResult.value.trim()) studio.setPrompts({ prompt: fields.enhanceResult.value.trim() });
        });
        // The standard instruction is put in the field to be changed; an empty field stands for it
        for (const [engine, button] of [['qwen', 'enhanceAskDefault'], ['gemma', 'enhanceAskGemmaDefault']]) {
            $(button).addEventListener('click', () => {
                fields[ENGINES[engine].asks].value = ASKS[engine];
                studio.save();
            });
        }
        $('enhanceGet').addEventListener('click', () => studio.components.start(ENGINES[this.values.enhanceEngine].component));
        studio.components.watchers.push(() => this.refresh());
        this.refresh();
    }

    // What the engine chosen lacks, and the button that brings it
    refresh() {
        const engine = this.#engine();
        const { component, found } = ENGINES[engine];
        const file = this.studio.components?.stateOf(component);
        const ready = Boolean(this.studio.capabilities[found]) && (engine !== 'tipo' || this.hasEnhancer);
        let note = '';
        if (!ready) {
            if (engine === 'tipo' && !this.hasEnhancer) note = t('enhance.restart');
            else note = file?.state === 'present' ? t('enhance.reload') : t(`enhance.no.${engine}`);
        }
        $('enhanceMissing').hidden = !note;
        $('enhanceMissingText').textContent = [note, file?.state === 'loading' || file?.state === 'error' ? file.text : ''].filter(Boolean).join(' ');
        $('enhanceGet').hidden = !(file?.state === 'missing' || file?.state === 'error');
        // Qwen writes sentences only
        $('enhanceWhatField').hidden = engine === 'qwen';
        $('enhanceSlow').hidden = engine === 'tipo';
        $('enhanceSlow').textContent = t(`enhance.slow.${engine}`);
        $('enhanceTipoAsk').hidden = engine !== 'tipo';
        $('enhanceQwenAsk').hidden = engine !== 'qwen';
        $('enhanceGemmaAsk').hidden = engine !== 'gemma';
    }

    // The texts a finished run of a language model has brought; `asked` is what it was made of
    result(made, { source, what }) {
        this.#variants = [];
        for (const text of made) this.#add(source, partsOfLlm(text), what);
    }

    // The first one is taken at once; the rest wait to be chosen
    #add(source, parts, what) {
        const whole = enlarged(source, parts, what);
        const added = whole.slice(source.replace(/[\s,]+$/, '').length).replace(/^[\s,.]+/, '');
        this.#variants.push({ whole, added });
        if (this.#variants.length === 1) this.#take(whole);
        else this.#showVariants();
    }

    #take(whole) {
        this.studio.fields.enhanceResult.value = whole;
        this.studio.save();
        this.#showVariants();
    }

    #showVariants() {
        const chosen = this.studio.fields.enhanceResult.value;
        const several = this.#variants.length > 1;
        $('enhanceVariants').hidden = !several;
        $('enhanceVariants').replaceChildren(...(several ? this.#variants : []).map(({ whole, added }) => {
            const card = element('button', { type: 'button', textContent: added || '—' });
            card.setAttribute('aria-pressed', whole === chosen);
            card.addEventListener('click', () => this.#take(whole));
            return card;
        }));
    }

    async run() {
        const { studio, values } = this;
        const engine = this.#engine();
        const model = studio.capabilities[ENGINES[engine].found];
        const source = values.enhancePrompt.trim() || values.prompt.trim();
        const idea = ideaOf(source);
        const problem = (!(model && (engine !== 'tipo' || this.hasEnhancer)) && t('enhance.unavailable'))
            || (!idea && t('enhance.empty'));
        if (problem) {
            studio.status(problem);
            return;
        }
        const { enhanceLength: length, enhanceWhat: what } = values;
        const count = Math.min(MOST, Math.max(1, Math.round(values.enhanceCount) || 1));
        const seeds = Array.from({ length: count }, () => studio.randomSeed());
        if (engine !== 'tipo') {
            const { type, asks } = ENGINES[engine];
            const pipeline = new EnhancePipeline({ model, type, idea, length, seeds, ask: values[asks], standard: ASKS[engine] });
            // Qwen writes sentences; Gemma what the tab says
            if (await studio.runs.send(pipeline, { enhance: { source, what: engine === 'qwen' ? 'sentences' : what } })) studio.status(t('queue.queued'));
            return;
        }
        if (this.#writing) return;
        this.#writing = true;
        studio.status(t('enhance.writing'));
        const began = Date.now();
        // "Stop all" ends a long row of variants after the one being written
        const calledOff = studio.runs.series();
        try {
            this.#variants = [];
            this.#showVariants();
            for (const seed of seeds) {
                if (calledOff()) break;
                this.#add(source, await this.#ask(source, seed), what);
            }
            studio.status(t('reports.doneIn', { seconds: ((Date.now() - began) / 1000).toFixed(1) }));
        } catch (error) {
            studio.status(t('common.error', { message: error.message }));
        } finally {
            this.#writing = false;
        }
    }
}
