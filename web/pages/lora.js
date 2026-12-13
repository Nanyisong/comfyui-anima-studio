// The LoRA lab: mark LoRAs, set weights and prompts, and see a row of pictures for
// each, all with the same seed.

import { imageUrl } from '../comfy/api.js';
import { previewFrom } from '../comfy/loras.js';
import { confirmed, disarm } from '../core/confirm.js';
import { $, button, element, fill } from '../core/dom.js';
import { newId } from '../core/id.js';
import { expander } from '../data/templates.js';
import { labPlan, promptsOf, sizeOf } from '../lora/plan.js';
import { GenerationPipeline } from '../pipelines/generation.js';
import { SAVE_NODE } from '../pipelines/pipeline.js';
import { RATIOS } from '../pipelines/size.js';
import { generationParams } from './generate.js';
import { Page } from './page.js';
import { t } from '../i18n/index.js';

// Asking again above this
const MANY = 40;
// What the tab keeps as typed, by the name of its field: lab + Name
const FIELDS = ['prompts', 'negative', 'weights', 'seed', 'steps', 'cfg', 'ratio', 'megapixels'];
const FLAGS = ['words', 'baseline'];

const fieldOf = (name) => $(`lab${name[0].toUpperCase()}${name.slice(1)}`);

// A picture of a row, large over everything
function look(url) {
    const dialog = element('dialog', { className: 'lab-look' });
    dialog.append(element('img', { src: url, alt: '' }));
    dialog.addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => dialog.remove());
    document.body.append(dialog);
    dialog.showModal();
}

export class LoraPage extends Page {
    label = t('lab.label');
    // Every LoRA of Anima with its title and folder
    #entries = [];
    // 'pick' or 'results'
    #view = 'pick';
    // Counts the starts, so that the loop of an older one stops sending
    #round = 0;
    #ready = false;

    constructor(studio) {
        super(studio, 'lora', 'tabLora');
        this.go = $('generate');
    }

    get state() {
        return this.values.lab;
    }

    mount() {
        for (const name of FIELDS) {
            const field = fieldOf(name);
            field.addEventListener('input', () => {
                this.state[name] = field.value;
                this.studio.settings.store();
                this.#count();
            });
        }
        for (const name of FLAGS) {
            const field = fieldOf(name);
            field.addEventListener('change', () => {
                this.state[name] = field.checked;
                this.studio.settings.store();
                this.#count();
            });
        }
        // The fields stand in the form of the page: Enter alone must not start the check
        this.panel.addEventListener('keydown', (event) => {
            if (event.key === 'Enter' && event.target.matches('input') && !event.ctrlKey) event.preventDefault();
        });
        const filter = () => {
            this.values.labFilter = { query: $('labSearch').value, folder: $('labFolder').value };
            this.studio.settings.store();
            this.#drawCards();
        };
        $('labSearch').addEventListener('input', filter);
        $('labFolder').addEventListener('change', filter);
        $('labTabPick').addEventListener('click', () => this.#show('pick'));
        $('labTabResults').addEventListener('click', () => this.#show('results'));
        $('labMarkShown').addEventListener('click', () => this.#setPicked([...new Set([...this.state.picked, ...this.#shown().map((entry) => entry.name)])]));
        $('labMarkUsed').addEventListener('click', () => this.#setPicked(this.values.loras.map((lora) => lora.name)));
        $('labMarkNone').addEventListener('click', () => this.#setPicked([]));
        fill($('labRatio'), RATIOS, this.state.ratio);
        this.#ready = true;
    }

    tabChanged() {
        if (this.#ready && this.values.tab === 'lora') this.#open();
    }

    async #open() {
        const { state } = this;
        for (const name of FIELDS) fieldOf(name).value = state[name];
        for (const name of FLAGS) fieldOf(name).checked = state[name];
        this.#show(state.result ? 'results' : 'pick');
        this.#say(t('lab.reading'));
        try {
            // Turbo has its own block, and a picture of it alone would tell nothing
            this.#entries = (await this.studio.lora.all('Anima')).filter((entry) => !/turbo/i.test(entry.name));
        } catch (error) {
            this.#say(t('library.listFailed', { error: error.message }));
            return;
        }
        const folders = [...new Set(this.#entries.map((entry) => entry.folder))].sort((a, b) => a.localeCompare(b));
        $('labFolder').replaceChildren(new Option(t('library.allFolders'), '*'), ...folders.map((name) => new Option(name || t('lab.noFolder'), name)));
        const { query, folder } = this.values.labFilter;
        $('labSearch').value = query;
        if (folders.includes(folder)) $('labFolder').value = folder;
        this.#drawCards();
        this.#drawChosen();
        this.#count();
    }

    #say(text) {
        $('labNote').textContent = text;
    }

    #picked() {
        return this.state.picked.map((name) => this.#entries.find((entry) => entry.name === name)).filter(Boolean);
    }

    #plan() {
        const loras = this.#picked().map(({ title, folder, ...lora }) => lora);
        return labPlan({ ...this.state, prompt: this.values.prompt, loras });
    }

    // The button of the page says how much a start will draw
    #count() {
        if (this.values.tab !== 'lora') return;
        const rows = this.#plan();
        const total = typeof rows === 'string' ? 0 : sizeOf(rows);
        disarm(this.go);
        this.go.textContent = t('lab.start', { count: total });
        this.go.disabled = !total;
        this.#say(typeof rows === 'string' ? rows : this.#picked().length ? '' : t('lab.markHint'));
    }

    #shown() {
        const words = $('labSearch').value.toLowerCase().split(/\s+/).filter(Boolean);
        const folder = $('labFolder').value;
        return this.#entries.filter((entry) => (folder === '*' || entry.folder === folder)
            && words.every((word) => `${entry.title} ${entry.name}`.toLowerCase().includes(word)));
    }

    #markCards() {
        for (const card of $('labCards').children) card.setAttribute('aria-pressed', this.state.picked.includes(card.dataset.name));
    }

    #setPicked(names) {
        this.state.picked = names;
        this.studio.settings.store();
        this.#markCards();
        this.#drawChosen();
        this.#count();
    }

    #toggle(name) {
        const names = this.state.picked;
        this.#setPicked(names.includes(name) ? names.filter((each) => each !== name) : [...names, name]);
    }

    #drawCards() {
        const { lora } = this.studio;
        $('labCards').replaceChildren(...this.#shown().map((entry) => {
            const card = lora.card(entry);
            card.dataset.name = entry.name;
            card.addEventListener('click', () => this.#toggle(entry.name));
            // The picture marks the LoRA, its name opens the card
            const name = card.querySelector('span');
            name.className = 'lab-card-name';
            name.title = t('card.open');
            name.addEventListener('click', (event) => {
                event.stopPropagation();
                lora.onCard(entry.name);
            });
            return card;
        }));
        this.#markCards();
    }

    // The marked LoRAs, each with weights, a trigger word and a pre-prompt of its own
    #drawChosen() {
        const { state } = this;
        $('labChosen').replaceChildren(...this.#picked().map((entry) => {
            const own = state.own[entry.name] ?? {};
            const keep = (change) => {
                state.own[entry.name] = { ...state.own[entry.name], ...change };
                this.studio.settings.store();
                this.#count();
            };
            const weights = element('input', { type: 'text', value: own.weights ?? '', placeholder: t('lab.weightHint', { weight: entry.strength }), title: t('lab.ownWeights') });
            weights.addEventListener('input', () => keep({ weights: weights.value }));
            const word = element('select', { title: t('lab.word') });
            word.append(...entry.words.map((each) => new Option(each, each)), new Option(t('lab.noWord'), ''));
            word.value = own.word ?? entry.words[0] ?? '';
            word.addEventListener('change', () => keep({ word: word.value }));
            const before = element('textarea', { rows: 2, value: own.before ?? '', placeholder: t('lab.ownBefore') });
            before.addEventListener('input', () => keep({ before: before.value }));
            const row = element('div', { className: 'lab-chosen' });
            row.append(this.studio.lora.cardLink(entry.name, entry.title), button('✕', () => this.#toggle(entry.name)), weights, word, before);
            return row;
        }));
    }

    #drawResults() {
        const results = $('labResults');
        const { result } = this.state;
        if (!result) {
            results.replaceChildren(element('p', { className: 'hint', textContent: t('lab.resultsHint') }));
            return;
        }
        results.replaceChildren(...result.rows.map((row) => this.#resultRow(row, result.prompts)));
    }

    #resultRow(row, prompts) {
        const used = this.values.loras;
        const box = element('section', { className: 'lab-row' });
        const head = element('div', { className: 'lab-name' });
        head.append(row.lora ? this.studio.lora.cardLink(row.lora.name) : element('b', { textContent: t('lab.noLora') }));
        const strip = element('div', { className: 'lab-strip' });
        strip.append(...row.cells.map((cell) => {
            const figure = element('figure');
            const picture = cell.url ? element('img', { src: cell.url, alt: '' }) : element('div', { textContent: '…' });
            if (cell.url) picture.addEventListener('click', () => look(cell.url));
            const label = [prompts > 1 && t('lab.promptNo', { n: cell.number }), cell.weight !== undefined && t('lab.weightNo', { weight: cell.weight })]
                .filter(Boolean).join(' · ');
            figure.append(picture, element('figcaption', { textContent: label, title: cell.prompt }));
            if (row.lora) {
                const same = used.some((lora) => lora.name === row.lora.name && lora.strength === cell.weight);
                figure.append(button(same ? t('lab.taken') : t('lab.take'), () => {
                    this.studio.page('generate').useLora(row.lora, cell.weight);
                    this.#drawResults();
                }));
                if (cell.url) figure.append(this.#previewButton(row.lora.name, cell.url));
            }
            return figure;
        }));
        box.append(head, strip);
        return box;
    }

    // Makes a picture of the row the preview of its LoRA
    #previewButton(name, url) {
        const made = button(t('lora.makePreview'), async () => {
            const { lora } = this.studio;
            made.disabled = true;
            try {
                await previewFrom(lora.fileOf(name), url);
                await this.studio.page('generate').reloadLoras();
                for (const entry of this.#entries) Object.assign(entry, lora.previewOf(entry.name));
                this.#drawCards();
                made.textContent = t('lab.previewDone');
            } catch (error) {
                made.disabled = false;
                this.#say(error.message);
            }
        });
        return made;
    }

    #show(view) {
        this.#view = view;
        $('labPick').hidden = view !== 'pick';
        $('labResults').hidden = view !== 'results';
        $('labTabPick').setAttribute('aria-pressed', view === 'pick');
        $('labTabResults').setAttribute('aria-pressed', view === 'results');
        if (view === 'results') this.#drawResults();
    }

    async run() {
        const rows = this.#plan();
        if (typeof rows === 'string') {
            this.#say(rows);
            return;
        }
        if (!sizeOf(rows)) return;
        if (sizeOf(rows) > MANY && !confirmed(this.go, t('lab.confirmMany', { count: sizeOf(rows) }))) return;
        this.#say('');
        this.#show('results');
        const problem = await this.#draw(rows, Math.max(1, promptsOf(this.state.prompts).length));
        this.#drawResults();
        if (problem) this.#say(problem);
    }

    // Draws the rows; returns why it could not, if it could not
    async #draw(rows, prompts) {
        const { studio, state, values } = this;
        const own = String(state.seed).trim();
        const seed = own ? Number(own) : studio.fields.randomSeed.checked ? studio.randomSeed() : values.seed;
        if (!Number.isFinite(seed)) return t('lab.seedNumber');
        const negative = state.negative.trim() || values.negative;
        const problem = studio.templateProblem(negative, ...rows.flatMap((row) => row.cells.map((cell) => cell.prompt)));
        if (problem) return problem;
        const { lists } = studio;
        const preset = studio.settings.preset();
        const used = {
            ...preset, seed,
            steps: Number(state.steps) || preset.steps,
            cfg: Number(String(state.cfg).replace(',', '.')) || preset.cfg,
            ratio: state.ratio,
            megapixels: Number(String(state.megapixels).replace(',', '.')) || 0.6,
        };
        const round = ++this.#round;
        const stopped = studio.runs.series();
        const calledOff = () => round !== this.#round || stopped();
        await studio.runs.takeBackWhere((run) => run.lab);
        const id = newId();
        state.result = {
            id, prompts,
            rows: rows.map((row) => ({
                lora: row.lora,
                cells: row.cells.map(({ prompt, number, weight }) => ({ prompt: expander(lists, seed)(prompt), number, weight })),
            })),
        };
        studio.settings.store();
        this.#render();
        for (const [rowIndex, row] of rows.entries()) {
            for (const [index, cell] of row.cells.entries()) {
                const pipeline = new GenerationPipeline(generationParams({
                    ...values, ...used,
                    // ComfyUI loads a LoRA by its file, a cell keeps it by its name
                    loras: cell.loras.map((each) => ({ ...each, file: studio.lora.fileOf(each.name) })),
                    prompt: state.result.rows[rowIndex].cells[index].prompt,
                    negative: expander(lists, seed)(negative),
                    regionsOn: false, controlOn: false, refOn: false, autoDetail: false, autoUpscale: false,
                })).previewOnly();
                const label = row.lora?.name ?? t('lab.noLora');
                const snapshot = { lab: { id, row: rowIndex, index }, kind: t('kind.labCheck'), prompt: label };
                if (!await studio.runs.sendUnless(calledOff, pipeline, snapshot)) {
                    return calledOff() ? null : $('status').textContent;
                }
            }
        }
        studio.status(t('queue.queued'));
        return null;
    }

    // A picture has arrived
    #render() {
        if (this.values.tab === 'lora' && this.#view === 'results') this.#drawResults();
    }

    result(lab, history) {
        const { result } = this.state;
        const cell = lab.id === result?.id && result.rows[lab.row].cells[lab.index];
        const [image] = history.outputs[SAVE_NODE]?.images ?? [];
        const failed = history.status.messages.find(([type]) => type === 'execution_error');
        if (cell && image) {
            cell.url = imageUrl(image);
            this.studio.settings.store();
            this.#render();
        }
        this.studio.status(failed ? t('common.error', { message: failed[1].exception_message }) : image ? t('reports.done') : t('reports.stopped'));
        if (failed) this.#say(t('common.error', { message: failed[1].exception_message }));
    }
}
