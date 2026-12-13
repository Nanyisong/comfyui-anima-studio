// A grid of variants of one setting: one picture for each value.

import { $ } from '../core/dom.js';
import { newId } from '../core/id.js';
import { gridParams, gridTitle, variants } from '../data/variants.js';
import { initGridView } from './compare.js';
import { t } from '../i18n/index.js';

export class VariantsGrid {
    #view = null;

    // `generator` has generation(seed, variant)
    constructor(studio, generator) {
        this.studio = studio;
        this.generator = generator;
    }

    mount() {
        const { studio } = this;
        this.#view = initGridView({
            view: $('grid'),
            title: $('gridTitle'),
            cells: $('gridCells'),
            close: $('gridClose'),
            getGrid: () => studio.values.grid,
            onClose: () => {
                studio.values.grid = null;
                studio.settings.store();
                this.#view.render();
            },
            onPick: (entry) => studio.viewer.open(entry),
        });
        this.#view.render();
        studio.fields.gridParam.addEventListener('input', () => {
            studio.values.gridParam = studio.fields.gridParam.value;
        });
    }

    // What a grid can vary changes with Turbo and the LoRAs
    fillParams() {
        const { fields, values } = this.studio;
        const params = gridParams({ loras: this.studio.activeLoras(), turbo: fields.turbo.checked });
        fields.gridParam.replaceChildren(...params.map(([value, label]) => new Option(label, value)));
        // The LoRAs arrive late, so the choice is kept until the user makes another
        if (params.some(([value]) => value === values.gridParam)) fields.gridParam.value = values.gridParam;
    }

    // One picture for each value, all with the same seed unless the seed is what varies
    async queue() {
        const { studio } = this;
        const { fields, values } = studio;
        const seed = fields.randomSeed.checked ? studio.randomSeed() : values.seed;
        const list = variants(fields.gridParam.value, values.gridValues, { seed, loras: studio.activeLoras() });
        if (typeof list === 'string') {
            studio.status(list);
            return;
        }
        fields.seed.value = seed;
        const id = newId();
        values.grid = { id, title: gridTitle(fields.gridParam.value), cells: list.map(({ label }) => ({ label })) };
        studio.save();
        this.#view.render();
        const calledOff = studio.runs.series();
        for (const [index, { label, patch }] of list.entries()) {
            const run = await this.generator.generation(patch.seed ?? seed, { patch, grid: { id, index, label } });
            if (!run || !await studio.runs.sendUnless(calledOff, run.pipeline, run.snapshot)) return;
            studio.status(t('queue.queued'));
        }
    }

    // A finished picture takes its cell
    arrived(grid, entry) {
        const shown = this.studio.values.grid;
        if (grid.id !== shown?.id) return;
        shown.cells[grid.index].entry = entry;
        this.studio.settings.store();
        this.#view.render();
    }

    // A deleted picture leaves the grid, or its name would show the next picture under it
    removed(name) {
        for (const cell of this.studio.values.grid?.cells ?? []) if (cell.entry?.name === name) delete cell.entry;
        this.studio.settings.store();
        this.#view?.render();
    }
}
