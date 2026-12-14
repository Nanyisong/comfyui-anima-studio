// The character cards on the generation page: a card that was made on the tab of the
// characters is put into the prompt, a region or the reference.

import { $ } from '../core/dom.js';
import { referenceSlot, searchCards } from '../data/characters.js';
import { appendPrompt } from '../data/prompt.js';
import { t } from '../i18n/index.js';

export class CharactersBlock {
    chosen = '';
    // Called when the names change
    onList = () => {};

    constructor(studio, page) {
        Object.assign(this, { studio, page });
    }

    get names() {
        return this.studio.characterCards.names;
    }

    mount() {
        const { studio } = this;
        $('characterPrompt').addEventListener('click', () => this.toPrompt(this.chosen));
        $('characterReference').addEventListener('click', () => this.toReference(this.chosen));
        $('characterManage').addEventListener('click', () => studio.showTab('characters'));
        $('characterSearch').addEventListener('input', () => this.render());
        // Enter would start a generation: the field stands in the same form
        $('characterSearch').addEventListener('keydown', (event) => event.key === 'Enter' && event.preventDefault());
        studio.characterCards.listen(() => this.render());
        this.render();
    }

    render() {
        const { characterCards } = this.studio;
        const { names } = this;
        const shown = searchCards(characterCards.cards, names, $('characterSearch').value ?? '');
        // What is not seen is not acted on
        if (!shown.includes(this.chosen)) this.chosen = '';
        $('characterSearch').hidden = !names.length;
        $('characterNone').hidden = !names.length || Boolean(shown.length);
        $('characterCards').replaceChildren(...shown.map((name) => characterCards.button(name, name === this.chosen, () => {
            this.chosen = name === this.chosen ? '' : name;
            this.render();
        })));
        $('characterEmpty').hidden = Boolean(names.length);
        $('characterActions').hidden = !this.chosen;
        const card = characterCards.cards[this.chosen];
        $('characterReference').hidden = !card?.image || this.studio.fields.refOn.disabled;
        $('charactersNote').textContent = names.length ? t('characters.count', { count: names.length }) : '';
        this.onList();
    }

    // The tags of a card, its LoRAs added to the generation on the way
    use(name) {
        const { tags, loras } = this.studio.characterCards.cards[name];
        if (loras.length && this.studio.lora.available) {
            this.page.addLoras(loras);
        }
        return tags;
    }

    toPrompt(name) {
        const { fields } = this.studio;
        const tags = this.use(name);
        if (!fields.prompt.value.includes(tags)) fields.prompt.value = appendPrompt(fields.prompt.value, tags);
        this.page.markWords();
        this.studio.save();
        this.studio.status(t('characters.added', { name }));
    }

    toReference(name) {
        const { studio } = this;
        const { image } = studio.characterCards.cards[name];
        const slot = referenceSlot(studio.values, image);
        studio.values[slot] = image;
        studio.values.refOn = studio.fields.refOn.checked = true;
        studio.save();
        this.page.reference.show();
        studio.status(t(slot === 'refImage' ? 'characters.referred' : 'characters.referredSecond', { name }));
    }
}
