// The tab of characters: cards are made, changed and removed here. The generation page
// only uses them.

import { ImageInput, pastedPicture } from '../blocks/image-input.js';
import { confirmed, disarm } from '../core/confirm.js';
import { $ } from '../core/dom.js';
import { cardLoras, searchCards, withLoras } from '../data/characters.js';
import { toggleWord } from '../data/prompt.js';
import { t } from '../i18n/index.js';
import { LoraPicker } from '../lora/picker.js';
import { Page } from './page.js';

export class CharactersPage extends Page {
    chosen = '';
    // The card being made or changed, null while the form is closed
    draft = null;
    input = null;
    // The LoRAs of the card in the form, those of its picker
    #loras = [];
    #picker = null;
    // What its search was left at; the one of the generation page is its own
    #filter = { query: '', anima: true };

    constructor(studio) {
        super(studio, 'characters', 'tabCharacters');
    }

    get #cards() {
        return this.studio.characterCards;
    }

    mount() {
        const { studio } = this;
        this.input = new ImageInput('character', {
            currentResult: () => studio.currentResult(),
            get: () => this.draft?.image,
            set: (image) => {
                if (this.draft) this.draft.image = image;
            },
            onError: (text) => studio.status(text),
        });
        $('characterNew').addEventListener('click', () => this.edit(''));
        $('characterEdit').addEventListener('click', () => this.edit(this.chosen));
        $('characterDelete').addEventListener('click', () => {
            if (this.chosen && confirmed($('characterDelete'), t('common.confirmDelete'))) this.remove(this.chosen);
        });
        $('characterSave').addEventListener('click', () => this.save());
        $('characterCancel').addEventListener('click', () => this.close());
        $('characterLorasTake').addEventListener('click', () => this.#takeLoras());
        $('characterName').addEventListener('keydown', (event) => {
            if (event.key !== 'Enter') return;
            // Enter would start a generation: the field stands in the same form
            event.preventDefault();
            this.save();
        });
        $('characterShelfSearch').addEventListener('input', () => {
            disarm($('characterDelete'));
            this.render();
        });
        $('characterShelfSearch').addEventListener('keydown', (event) => event.key === 'Enter' && event.preventDefault());
        document.addEventListener('paste', (event) => this.#paste(event));
        this.#cards.listen(() => this.render());
        this.render();
        this.#cards.load();
    }

    // A copied picture goes to the card being written
    #paste(event) {
        const file = this.values.tab === this.id && pastedPicture(event);
        // Text copied along with a picture is meant for the text field it is pasted into
        if (!file || (event.target?.matches?.('input, textarea') && event.clipboardData.getData('text/plain'))) return;
        if (document.querySelector('dialog[open]')) return;
        event.preventDefault();
        if (!this.draft) return this.studio.status(t('image.pasteNowhere'));
        this.input.use(file, 'pasted.png');
    }

    render() {
        const cards = this.#cards;
        const { names } = cards;
        const shown = searchCards(cards.cards, names, $('characterShelfSearch').value ?? '');
        // What is not seen is not acted on
        if (!shown.includes(this.chosen)) this.chosen = '';
        $('characterShelfSearch').hidden = !names.length;
        $('characterShelfNone').hidden = !names.length || Boolean(shown.length);
        $('characterShelf').replaceChildren(...shown.map((name) => cards.button(name, name === this.chosen, () => {
            disarm($('characterDelete'));
            this.chosen = name === this.chosen ? '' : name;
            this.render();
        })));
        $('characterShelfActions').hidden = !this.chosen || Boolean(this.draft);
    }

    // Opens the form, for a new card with an empty name
    edit(name) {
        const card = this.#cards.cards[name];
        this.draft = { from: name, image: card?.image ?? null };
        $('characterName').value = name;
        $('characterTags').value = card?.tags ?? '';
        this.#showLoras(card?.loras ?? []);
        $('characterForm').hidden = false;
        $('characterNew').hidden = true;
        this.input?.show();
        this.render();
    }

    // The same picker as on the generation page, working on the LoRAs of the card
    #showLoras(loras) {
        const { studio, values } = this;
        const { lora } = studio;
        const entries = loras.map((each) => (lora.available ? lora.complete({ ...each, active: true }) : { ...each, active: true }));
        this.#loras.splice(0, this.#loras.length, ...entries);
        // Without the list of LoRAs a card keeps what it has
        $('characterLorasBlock').hidden = !lora.available;
        if (!lora.available) return;
        if (this.#picker) {
            this.#picker.render();
            return;
        }
        this.#picker = new LoraPicker($('characterPicker'), lora, {
            loras: this.#loras,
            blur: values.blurPreviews,
            filter: this.#filter,
            onFilter: () => {},
            onBlur: (on) => studio.page('generate').setBlur(on),
            // A trigger word belongs to the tags of the card
            onWord: (word) => {
                $('characterTags').value = toggleWord($('characterTags').value, word);
            },
            getPrompt: () => $('characterTags').value,
            onChange: () => {},
        });
        $('characterTags').addEventListener('input', this.#picker.markWords);
    }

    #takeLoras() {
        const active = this.values.loras.filter((each) => each.active);
        if (!active.length) return this.studio.status(t('characters.noActive'));
        const entries = active.map((each) => this.studio.lora.complete({ ...each }));
        this.#loras.splice(0, this.#loras.length, ...withLoras(this.#loras, entries));
        this.#picker?.render();
    }

    close() {
        this.draft = null;
        $('characterForm').hidden = true;
        $('characterNew').hidden = false;
        this.render();
    }

    async save() {
        const name = $('characterName').value.trim();
        const tags = $('characterTags').value.trim();
        if (!name || !tags) return this.studio.status(t('characters.needs'));
        const { from, image } = this.draft;
        if (name !== from && Object.hasOwn(this.#cards.cards, name)) return this.studio.status(t('characters.taken', { name }));
        const card = { tags, loras: cardLoras(this.#loras), image };
        const saved = await this.#cards.change((cards) => {
            if (from) delete cards[from];
            cards[name] = card;
        });
        if (!saved) return;
        // The card just saved is to be seen, whatever was searched for
        $('characterShelfSearch').value = '';
        this.chosen = name;
        this.close();
    }

    remove(name) {
        return this.#cards.change((cards) => delete cards[name]);
    }
}
