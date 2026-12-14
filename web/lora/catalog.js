// The LoRAs of this ComfyUI, as the studio's own server tells of them, and how they
// look on the page.

import { loraServer } from '../comfy/loras.js';
import { element } from '../core/dom.js';
import { t } from '../i18n/index.js';

// Civitai NSFW level of R: previews from it up are what the blur switch hides
const ADULT = 4;
// "anima\\x.safetensors" as ComfyUI lists it -> "anima/x"
const stem = (file) => file.replaceAll('\\', '/').replace(/\.[^./]+$/, '');
const baseName = (name) => name.split('/').pop();

// A LoRA entry as the pickers keep it
export const toEntry = ({ name, title, folder, strength, clipStrength, words, preview, nsfwLevel }) => ({
    name, title, folder, strength, clipStrength, words, preview, nsfwLevel, active: true,
});

export class LoraCatalog {
    // False until `connect` has got the list
    available = false;
    // Opens the card of a LoRA by its name; set by whoever draws cards
    onCard = () => {};
    #items = [];

    // Everything the server tells of each LoRA
    get items() {
        return this.#items;
    }

    async refresh() {
        this.#items = await loraServer.list();
    }

    async connect() {
        try {
            await this.refresh();
            this.available = true;
        } catch {
            this.available = false;
        }
        return this.available;
    }

    // The LoRAs of `base`, all of them without it, that have every word of `query`; with
    // `unknown` also those whose base model nothing tells
    search({ query = '', base, unknown = false, limit } = {}) {
        const words = query.toLowerCase().split(/\s+/).filter(Boolean);
        const found = this.#items.filter((item) => {
            if (base && item.base !== base && !(unknown && !item.base)) return false;
            const text = [item.name, item.title, ...item.tags, ...item.words].join('\n').toLowerCase();
            return words.every((word) => text.includes(word));
        });
        return found.slice(0, limit).map(toEntry);
    }

    // Every LoRA of a base model, the list read anew
    async all(base) {
        await this.refresh();
        return this.search({ base });
    }

    #find(name) {
        const wanted = name.replaceAll('\\', '/');
        // A name without its folder, as other programs and older settings write it
        return this.#items.find((item) => item.name === wanted)
            ?? this.#items.find((item) => baseName(item.name) === baseName(wanted));
    }

    // The ComfyUI file of a LoRA by its name, undefined if there is no such one
    fileOf(name) {
        return this.#find(name)?.file;
    }

    // The base model of a LoRA, empty if nothing tells it
    baseOf(name) {
        return this.#find(name)?.base ?? '';
    }

    // The preview of a LoRA as it is now, for entries kept from before
    previewOf(name) {
        const item = this.#find(name);
        return item && { preview: item.preview, nsfwLevel: item.nsfwLevel };
    }

    // A LoRA by its name as a picker keeps it
    entryOf(name) {
        const item = this.#find(name);
        return item && toEntry(item);
    }

    // A LoRA as a picker keeps it, from what a picture or an older visit has told of it
    complete(lora) {
        const known = this.entryOf(lora.name);
        const strength = lora.strength ?? known?.strength ?? 1;
        return {
            title: baseName(lora.name), words: [], preview: '', nsfwLevel: 0, ...known, ...lora,
            name: known?.name ?? lora.name, strength, clipStrength: lora.clipStrength ?? strength, active: lora.active ?? true,
        };
    }

    // The name of the LoRA of a ComfyUI file
    nameOfFile(file) {
        return this.#items.find((item) => stem(item.file) === stem(file))?.name;
    }

    // Marked here, blurred by the page while its switch is on
    blurred = (nsfwLevel) => nsfwLevel >= ADULT;

    preview({ preview: url, nsfwLevel }) {
        const video = /\.(mp4|webm)$/i.test(url);
        // A LoRA without a picture gets a drawn one
        const media = element(url ? (video ? 'video' : 'img') : 'div', url ? { src: url } : {});
        media.className = url ? 'lora-preview' : 'lora-preview none';
        media.classList.toggle('blurred', this.blurred(nsfwLevel));
        return media;
    }

    // A button with the preview of a LoRA and its name under it
    card(item, label = item.title) {
        const card = element('button', { type: 'button', title: item.title, className: 'lora-card' });
        card.append(this.preview(item), element('span', { textContent: label }));
        return card;
    }

    // The name of a LoRA as a button that opens its card
    cardLink(name, content = name, className = 'lora-open lora-name') {
        const link = element('button', { type: 'button', title: t('card.open'), className });
        link.append(content);
        link.addEventListener('click', () => this.onCard(name));
        return link;
    }
}
