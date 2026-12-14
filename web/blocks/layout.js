// The block of the regional prompter: rectangles over a frame of the picture and a text for
// each, which is drawn inside it.

import { $, element } from '../core/dom.js';
import { cleanBlocks, MAX_BLOCKS, moveRect, newBlock, resizeRect, SAFE_BLOCKS } from '../data/layout.js';
import { imageSize } from '../pipelines/size.js';
import { t } from '../i18n/index.js';

export class LayoutBlock {
    #boxes = [];
    // Whether ComfyUI has the node of the regions in its present form
    missing = false;

    constructor(studio, characters) {
        Object.assign(this, { studio, characters });
    }

    // The node is part of the studio, but ComfyUI has it only after a restart
    setup({ hasRegionsNode }) {
        this.missing = !hasRegionsNode;
        $('regionsMissing').hidden = hasRegionsNode;
    }

    mount() {
        const { fields, values } = this.studio;
        $('regionsAdd').addEventListener('click', () => {
            values.regions = [...values.regions, newBlock(values.regions)];
            // Adding a region means wanting to use it
            values.regionsOn = fields.regionsOn.checked = true;
            this.show();
            this.studio.save();
        });
        this.show();
    }

    // The frame and the fields, made anew from the settings
    show() {
        const { values } = this.studio;
        values.regions = cleanBlocks(values.regions);
        this.#boxes = values.regions.map((_, index) => this.#box(index));
        $('regionsFrame').replaceChildren(...this.#boxes);
        $('regionsList').replaceChildren(...values.regions.map((_, index) => this.#fields(index)));
        $('regionsAdd').disabled = values.regions.length >= MAX_BLOCKS;
        $('regionsMany').hidden = values.regions.length <= SAFE_BLOCKS;
        this.refresh();
    }

    // The frame has the proportions of the picture to be made
    refresh() {
        const { values } = this.studio;
        // Before anything draws them: the settings may hold rectangles of an earlier shape
        values.regions = cleanBlocks(values.regions);
        const [width, height] = imageSize(values);
        const frame = $('regionsFrame');
        frame.style.aspectRatio = `${width} / ${height}`;
        frame.style.width = `min(100%, ${Math.round((340 * width) / height)}px)`;
        $('regionsNote').textContent = values.regions.length ? t('regions.count', { count: values.regions.length }) : '';
    }

    #change(index, change) {
        const { regions } = this.studio.values;
        regions[index] = { ...regions[index], ...change };
        this.studio.save();
    }

    #place(box, { x, y, w, h }) {
        Object.assign(box.style, { left: `${x * 100}%`, top: `${y * 100}%`, width: `${w * 100}%`, height: `${h * 100}%` });
    }

    // The one used last lies on top, so that its corner can be reached where they overlap
    #raise(index) {
        this.#boxes.forEach((box, each) => { box.style.zIndex = each === index ? 1 : 0; });
    }

    #box(index) {
        const block = this.studio.values.regions[index];
        const box = element('div', { className: `region-box region${index}` });
        const handle = element('span', { className: 'region-handle' });
        box.append(
            element('span', { className: 'region-number', textContent: index + 1 }),
            element('span', { className: 'region-caption', textContent: block.text }),
            handle,
        );
        this.#place(box, block);
        box.addEventListener('pointerdown', (down) => {
            down.preventDefault();
            box.setPointerCapture(down.pointerId);
            this.#raise(index);
            const start = this.studio.values.regions[index];
            const change = down.target === handle ? resizeRect : moveRect;
            const area = $('regionsFrame').getBoundingClientRect();
            const move = (event) => {
                const next = change(start, (event.clientX - down.clientX) / area.width, (event.clientY - down.clientY) / area.height);
                this.#place(box, next);
                this.#change(index, next);
            };
            box.addEventListener('pointermove', move);
            box.addEventListener('lostpointercapture', () => box.removeEventListener('pointermove', move), { once: true });
        });
        return box;
    }

    #fields(index) {
        const { values } = this.studio;
        const text = element('textarea', { rows: 2, value: values.regions[index].text, placeholder: t('regions.who', { number: index + 1 }) });
        // The only way to a rectangle that another one covers entirely
        text.addEventListener('focus', () => this.#raise(index));
        text.addEventListener('input', () => {
            this.#change(index, { text: text.value });
            this.#boxes[index].querySelector('.region-caption').textContent = text.value;
        });
        const remove = element('button', { type: 'button', textContent: '✕', title: t('common.remove') });
        remove.addEventListener('click', () => {
            values.regions = values.regions.filter((_, each) => each !== index);
            this.show();
            this.studio.save();
        });
        const row = element('div', { className: `region-fields region${index}` });
        row.append(element('span', { className: 'region-number', textContent: index + 1 }), text, remove);
        const names = this.characters?.names ?? [];
        if (!names.length) return row;
        const select = element('select', { className: 'region-character' });
        select.append(new Option(t('characters.choose'), ''), ...names.map((name) => new Option(name, name)));
        select.addEventListener('change', () => {
            if (!select.value) return;
            text.value = this.characters.use(select.value);
            this.#change(index, { text: text.value });
            this.#boxes[index].querySelector('.region-caption').textContent = text.value;
            select.value = '';
        });
        const whole = element('div', { className: 'region-card' });
        whole.append(row, select);
        return whole;
    }
}
