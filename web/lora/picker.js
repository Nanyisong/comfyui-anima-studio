// The LoRAs of a generation: searching, adding, strengths and trigger words.

import { element } from '../core/dom.js';
import { hasWord } from '../data/prompt.js';
import { t } from '../i18n/index.js';

const SEARCH_DELAY_MS = 150;
const SEARCH_LIMIT = 12;

export class LoraPicker {
    #found = [];
    #searches = 0;
    #timer = null;

    // `loras` is changed in place
    constructor(root, catalog, { loras, onChange, onWord, getPrompt, blur, onBlur, filter: kept, onFilter }) {
        Object.assign(this, { catalog, loras, onChange, onWord, getPrompt, kept, onFilter });
        this.search = element('input', { type: 'search', placeholder: t('picker.search'), className: 'lora-search', value: kept.query });
        this.animaOnly = element('input', { type: 'checkbox', checked: kept.anima });
        const filter = element('label', { className: 'check' });
        filter.append(this.animaOnly, t('picker.animaOnly'));
        this.blur = element('input', { type: 'checkbox', checked: blur });
        const blurring = element('label', { className: 'check' });
        blurring.append(this.blur, t('picker.blur'));
        const switches = element('div', { className: 'row' });
        switches.append(filter, blurring);
        this.results = element('div', { className: 'lora-results' });
        this.selected = element('div', { className: 'lora-selected' });
        root.append(this.selected, this.search, switches, this.results);

        const keep = () => {
            Object.assign(this.kept, { query: this.search.value, anima: this.animaOnly.checked });
            this.onFilter();
        };
        this.search.addEventListener('input', () => {
            keep();
            clearTimeout(this.#timer);
            this.#timer = setTimeout(() => this.#runSearch(), SEARCH_DELAY_MS);
        });
        // Enter would otherwise submit the form and start a generation
        this.search.addEventListener('keydown', (event) => {
            if (event.key === 'Enter') event.preventDefault();
        });
        this.animaOnly.addEventListener('change', () => {
            keep();
            this.#runSearch();
        });
        this.blur.addEventListener('change', () => onBlur(this.blur.checked));
        this.#renderSelected();
        if (kept.query) this.#runSearch();
    }

    // After the list was replaced from outside
    render() {
        this.#renderSelected();
        this.#renderResults();
    }

    // Shows which words the prompt already has, so a click will remove them
    markWords = () => {
        for (const chip of this.selected.querySelectorAll('.lora-words button')) {
            const used = hasWord(this.getPrompt(), chip.textContent);
            chip.classList.toggle('used', used);
            chip.title = used ? t('picker.wordRemove') : t('picker.wordAdd');
        }
    };

    #changed() {
        this.onChange(this.loras);
        this.render();
    }

    async #runSearch() {
        const id = ++this.#searches;
        const query = this.search.value.trim();
        // Files put into the folders since the page was opened are found too
        if (query) await this.catalog.refresh().catch(() => {});
        if (id !== this.#searches) return;
        this.#found = query ? this.catalog.search({ query, base: this.animaOnly.checked ? 'Anima' : undefined, limit: SEARCH_LIMIT }) : [];
        this.#renderResults();
    }

    #renderResults() {
        this.results.replaceChildren(...this.#found.map((entry) => {
            const added = this.loras.some((lora) => lora.name === entry.name);
            const card = this.catalog.card(entry, added ? `✓ ${entry.title}` : entry.title);
            card.disabled = added;
            card.addEventListener('click', () => {
                const { title, folder, ...lora } = entry;
                this.loras.push(lora);
                this.#changed();
            });
            return card;
        }));
    }

    #numberInput(lora, key, label) {
        const input = element('input', { type: 'number', step: '0.05', value: lora[key] });
        input.addEventListener('input', () => {
            if (input.value === '') return;
            // CLIP strength follows model strength while the two are equal
            const linked = key === 'strength' && lora.clipStrength === lora.strength;
            lora[key] = Number(input.value);
            if (linked) {
                lora.clipStrength = lora.strength;
                input.closest('.lora-row').querySelector('[data-key=clipStrength]').value = lora.strength;
            }
            this.onChange(this.loras);
        });
        input.dataset.key = key;
        const wrap = element('label', { className: 'check', textContent: label });
        wrap.append(input);
        return wrap;
    }

    #row(lora, index) {
        const active = element('input', { type: 'checkbox', checked: lora.active });
        active.addEventListener('change', () => {
            lora.active = active.checked;
            this.#changed();
        });
        const remove = element('button', { type: 'button', textContent: '✕', title: t('common.remove') });
        remove.addEventListener('click', () => {
            this.loras.splice(index, 1);
            this.#changed();
        });
        const words = element('div', { className: 'lora-words' });
        words.append(...lora.words.map((word) => {
            const chip = element('button', { type: 'button', textContent: word });
            chip.addEventListener('click', () => {
                this.onWord(word);
                this.markWords();
            });
            return chip;
        }));

        const row = element('div', { className: lora.active ? 'lora-row' : 'lora-row inactive' });
        // The picture and the name open the card
        row.append(
            active,
            this.catalog.cardLink(lora.name, this.catalog.preview(lora), 'lora-open'),
            this.catalog.cardLink(lora.name),
            remove,
            this.#numberInput(lora, 'strength', t('common.strength')),
            this.#numberInput(lora, 'clipStrength', 'CLIP'),
            words,
        );
        return row;
    }

    #renderSelected() {
        this.selected.replaceChildren(...this.loras.map((lora, index) => this.#row(lora, index)));
        this.markWords();
    }
}
