// Turbo LoRA choice as cards. Without a query it offers the LoRAs named "turbo";
// with the catalogue any other LoRA of Anima can be searched for.

import { element } from '../core/dom.js';
import { t } from '../i18n/index.js';

const SEARCH_DELAY_MS = 300;
const SEARCH_LIMIT = 12;

const baseName = (file) => file.replaceAll('\\', '/').split('/').pop().replace(/\.[^.]+$/, '');

export const turboFiles = (files) => files.filter((file) => /turbo/i.test(baseName(file)) && /anima/i.test(file));

// What the picker offers: the LoRAs of Anima with the words of `query`, "turbo" without one.
// A LoRA nothing is known about may be one of Anima: it is offered when searched for, or
// when its file says so
export function turboChoices(catalog, files, query) {
    return catalog.search({ query: query || 'turbo', base: 'Anima', unknown: true }).flatMap((entry) => {
        const file = catalog.fileOf(entry.name);
        const fits = files.includes(file) && (query || catalog.baseOf(entry.name) || /anima/i.test(file));
        return fits ? [{ ...entry, file, title: baseName(file) }] : [];
    }).slice(0, SEARCH_LIMIT);
}

export class TurboPicker {
    #current;
    #searches = 0;
    #timer = null;

    constructor(root, catalog, { files, selected, onSelect }) {
        Object.assign(this, { catalog, files, onSelect });
        this.#current = selected;
        this.search = element('input', { type: 'search', placeholder: t('turbo.search'), hidden: !catalog.available });
        this.cards = element('div', { className: 'lora-results' });
        root.append(this.search, this.cards);

        this.search.addEventListener('input', () => {
            clearTimeout(this.#timer);
            this.#timer = setTimeout(() => this.render(), SEARCH_DELAY_MS);
        });
        // Enter would otherwise submit the form and start a generation
        this.search.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') event.preventDefault();
        });
    }

    select(file) {
        this.#current = file;
        return this.render();
    }

    // Preview and title come from the catalogue; the file name stands in without it
    #candidates(query) {
        const plain = (file) => ({ file, title: baseName(file), preview: '' });
        if (!this.catalog.available) return turboFiles(this.files).map(plain);
        return turboChoices(this.catalog, this.files, query);
    }

    async render() {
        const id = ++this.#searches;
        const query = this.search.value.trim();
        const items = this.#candidates(query);
        if (id !== this.#searches) return;
        // The chosen one stays visible even when it is not a "turbo" by name
        if (!query && this.#current && !items.some((item) => item.file === this.#current)) {
            items.unshift({ file: this.#current, title: baseName(this.#current), preview: '' });
        }
        this.cards.replaceChildren(...items.map((item) => {
            const card = this.catalog.card(item);
            card.classList.toggle('chosen', item.file === this.#current);
            card.addEventListener('click', () => {
                this.#current = item.file;
                this.onSelect(item.file);
                this.search.value = '';
                this.render();
            });
            return card;
        }));
    }
}
