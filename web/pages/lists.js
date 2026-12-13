// The lists tab: the lists for prompt templates, and the check of a list, which draws
// a small picture for each line to see which the model knows.

import { initCheckView } from '../blocks/check-view.js';
import { initLists } from '../blocks/lists-editor.js';
import { imageUrl } from '../comfy/api.js';
import { $ } from '../core/dom.js';
import { newId } from '../core/id.js';
import { checkPage, isStyleList, STYLE_PROMPT } from '../data/check.js';
import { appendPrompt } from '../data/prompt.js';
import { expandSettings, linesOf } from '../data/templates.js';
import { GenerationPipeline } from '../pipelines/generation.js';
import { SAVE_NODE } from '../pipelines/pipeline.js';
import { generationParams } from './generate.js';
import { Page } from './page.js';
import { t } from '../i18n/index.js';

export class ListsPage extends Page {
    #editor = null;
    #view = null;
    // Counts the starts of a check, so that the loop of an older one stops sending
    #round = 0;

    constructor(studio) {
        super(studio, 'lists', 'tabLists');
    }

    // The lists by name, as templates take them
    get lists() {
        return this.#editor.all();
    }

    get names() {
        return this.#editor.names;
    }

    mount() {
        const { studio, values } = this;
        const { fields } = studio;
        this.#editor = initLists({
            select: $('listSelect'),
            add: $('listAdd'),
            remove: $('listRemove'),
            nameField: $('listName'),
            textField: $('listText'),
            count: $('listCount'),
            insert: $('listInsert'),
            onInsert: (template) => {
                fields.prompt.value = appendPrompt(fields.prompt.value, template);
                fields.prompt.dispatchEvent(new Event('input', { bubbles: true }));
                studio.status(t('lists.inserted', { template }));
            },
            onError: (text) => studio.status(text),
            onShow: (list) => {
                $('checkPrompt').value = this.#promptOf(list);
            },
        });
        $('checkPrompt').addEventListener('input', () => {
            values.checkPrompts[this.#editor.current()] = $('checkPrompt').value;
            studio.settings.store();
        });
        this.#view = initCheckView({
            view: $('check'),
            title: $('checkTitle'),
            cells: $('checkCells'),
            footer: $('checkFooter'),
            previous: [$('checkPrevious'), $('checkPreviousEnd')],
            next: [$('checkNext'), $('checkNextEnd')],
            close: [$('checkClose'), $('checkCloseEnd')],
            getCheck: () => values.check,
            onPage: (direction) => this.#turn(direction),
            describe: (cell, index) => this.#describe(cell, index),
            onClose: () => {
                values.check = null;
                studio.settings.store();
                this.#view.render();
            },
            onPick: (cell) => window.open(cell.url, '_blank'),
        });
        this.#view.render();
        // Enter in these fields would start a generation
        for (const name of ['checkSize', 'checkFrom']) {
            fields[name].addEventListener('keydown', (event) => event.key === 'Enter' && event.preventDefault());
        }
        $('checkStart').addEventListener('click', () => {
            studio.save();
            const seed = fields.randomSeed.checked ? studio.randomSeed() : values.seed;
            this.#check(this.#editor.current(), Math.max(0, Math.round(values.checkFrom) - 1 || 0), seed);
        });
        $('listSample').addEventListener('click', () => {
            const problem = studio.templateProblem(values.prompt);
            $('listResult').textContent = problem ?? expandSettings(values, this.lists, studio.randomSeed()).prompt;
        });
    }

    // The prompt of a check is kept for each list; artists and styles start with their own
    #promptOf(list) {
        return this.values.checkPrompts[list] ?? (isStyleList(list) ? STYLE_PROMPT : this.values.checkPrompt);
    }

    // One page of a list, a picture for each line
    async #check(list, from, seed) {
        const { studio, values } = this;
        studio.save();
        const lists = this.lists;
        const size = Math.min(48, Math.max(1, Math.round(values.checkSize) || 12));
        const page = checkPage(lists[list] ?? '', this.#promptOf(list), lists, { from, size, seed });
        if (!page.length) {
            studio.status(t('lists.noLines'));
            return;
        }
        const problem = studio.templateProblem(values.negative, ...page.map((each) => each.prompt));
        if (problem) {
            studio.status(problem);
            return;
        }
        const loras = studio.activeLoras();
        await this.#draw(
            { list, title: t('lists.checkTitle', { list }), from, size, seed, total: linesOf(lists[list]).length },
            page.map(({ line, prompt }) => ({ cell: { label: line, line }, prompt, loras })),
        );
    }

    // Small pictures, none of them saved to the gallery: [{ cell, prompt, loras }]
    async #draw(state, runs) {
        const { studio, values } = this;
        const round = ++this.#round;
        const stopped = studio.runs.series();
        const calledOff = () => round !== this.#round || stopped();
        // What still waits from an earlier page is of no use now
        await studio.runs.takeBackWhere((run) => run.check);
        const id = newId();
        values.check = { ...state, id, cells: runs.map(({ cell }) => ({ ...cell })) };
        studio.settings.store();
        this.#view.render();
        const used = { ...studio.settings.preset(), seed: state.seed };
        for (const [index, { cell, prompt, loras }] of runs.entries()) {
            const pipeline = new GenerationPipeline(generationParams({
                ...values, ...used, prompt, loras, ratio: '2:3', megapixels: 0.6,
                regionsOn: false, controlOn: false, refOn: false, autoDetail: false, autoUpscale: false,
            })).previewOnly();
            if (!await studio.runs.sendUnless(calledOff, pipeline, { check: { id, index }, kind: t('kind.check'), prompt: cell.label })) return;
            studio.status(t('queue.queued'));
        }
    }

    // A picture of a check goes to its cell, not to the gallery
    result(check, history) {
        const { values } = this;
        const cell = check.id === values.check?.id && values.check.cells[check.index];
        const [image] = history.outputs[SAVE_NODE]?.images ?? [];
        if (cell && image) {
            cell.url = imageUrl(image);
            this.studio.settings.store();
            this.#view.render();
        }
        const failed = history.status.messages.find(([type]) => type === 'execution_error');
        this.studio.status(failed ? t('common.error', { message: failed[1].exception_message }) : image ? t('reports.done') : t('reports.stopped'));
    }

    // What a card of a check can do
    #describe(cell, index) {
        const dropped = cell.dropped !== undefined;
        return { dimmed: dropped, actions: [[dropped ? t('lists.putBack') : t('lists.dropLine'), () => this.#toggleLine(index)]] };
    }

    #toggleLine(index) {
        const { check } = this.values;
        const cell = check.cells[index];
        if (cell.dropped === undefined) {
            const at = this.#editor.drop(check.list, cell.line);
            if (at < 0) {
                this.studio.status(t('lists.lineGone'));
                return;
            }
            cell.dropped = at;
        } else {
            this.#editor.restore(check.list, cell.line, cell.dropped);
            delete cell.dropped;
        }
        this.studio.settings.store();
        this.#view.render();
    }

    // The next or the previous page, with the same seed
    #turn(direction) {
        const { check } = this.values;
        // The lines dropped here have moved the rest up
        const dropped = check.cells.filter((cell) => cell.dropped !== undefined).length;
        const from = direction > 0 ? check.from + check.size - dropped : Math.max(0, check.from - check.size);
        this.studio.fields.checkFrom.value = from + 1;
        this.#check(check.list, from, check.seed);
    }
}
