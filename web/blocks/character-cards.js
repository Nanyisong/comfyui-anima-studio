// The character cards, read and written in one place: the tab that makes them and the
// generation page that uses them both show this list. They are a file of the ComfyUI
// user, so that they do not go with the browser's data.

import { viewUrl } from '../comfy/api.js';
import { userFile } from '../comfy/userdata.js';
import { element } from '../core/dom.js';
import { cleanCharacters } from '../data/characters.js';
import { t } from '../i18n/index.js';

const file = userFile('anima-studio-characters.json');

const read = async () => cleanCharacters(await file.read());

export class CharacterCards {
    cards = {};
    #listeners = [];
    // The change being written, which the next one waits for
    #writing = Promise.resolve();

    constructor(studio) {
        this.studio = studio;
    }

    get names() {
        return Object.keys(this.cards).sort((a, b) => a.localeCompare(b));
    }

    // `listener` is called whenever the cards change
    listen(listener) {
        this.#listeners.push(listener);
    }

    #tell() {
        for (const listener of this.#listeners) listener();
    }

    async load() {
        try {
            this.cards = await read();
            this.#tell();
        } catch (error) {
            this.studio.status(t('characters.readFailed', { error: error.message }));
        }
    }

    // Read again before a change: another tab of the browser may have saved its own.
    // One change at a time: a second one reading before the first is written would
    // write the file without it
    change(edit) {
        const done = this.#writing.then(() => this.#write(edit));
        this.#writing = done;
        return done;
    }

    async #write(edit) {
        try {
            const cards = await read();
            edit(cards);
            const response = await file.write(JSON.stringify(cards));
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            this.cards = cards;
            this.#tell();
            return true;
        } catch (error) {
            this.studio.status(t('characters.saveFailed', { error: error.message }));
            return false;
        }
    }

    // A card as a button with its picture and name
    button(name, chosen, onClick) {
        const { image, tags } = this.cards[name];
        const picture = element(image ? 'img' : 'div', image ? { src: viewUrl(image.file) } : {});
        picture.className = image ? 'lora-preview' : 'lora-preview none';
        const made = element('button', { type: 'button', title: tags, className: 'lora-card' });
        made.classList.toggle('chosen', chosen);
        made.append(picture, element('span', { textContent: name }));
        made.addEventListener('click', onClick);
        return made;
    }
}
