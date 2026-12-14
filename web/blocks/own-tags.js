// The booru tags of the user's own, typed in the settings or loaded from a file, and kept as
// a file of the ComfyUI user. They are offered before those the tagger knows.

import { userFile } from '../comfy/userdata.js';
import { $ } from '../core/dom.js';
import { t } from '../i18n/index.js';
import { OWN } from './tags.js';

const file = userFile('anima-studio-tags.json');

// As a tag is written in a prompt: spaces between words (`^_^` is left alone), and brackets
// without the backslashes, which are added when it is inserted
const asTag = (name) => name.trim()
    .replace(/(?<=[\p{L}\p{N})])_(?=[\p{L}\p{N}(])/gu, ' ')
    .replace(/\\(?=[()])/g, '');

// One tag per line, or several between commas
export const parseTags = (text) => [...new Set(text.split(/[\n,]/).map(asTag).filter(Boolean))];

// The names of a file: a table (.csv) holds one tag per row, in its `name` column if it
// has a header and else in the first one; any other file is read as the text is
export function tagsOfFile(fileName, content) {
    if (!/\.csv$/i.test(fileName)) return parseTags(content);
    const rows = content.replace(/^﻿/, '').split(/\r?\n/).map((row) => row.match(/"(?:[^"]|"")*"|[^,]+|(?<=^|,)(?=,|$)/g) ?? []);
    const cell = (text = '') => (text.startsWith('"') ? text.slice(1, -1).replaceAll('""', '"') : text);
    const column = rows[0]?.map(cell).indexOf('name') ?? -1;
    return [...new Set(rows.slice(column < 0 ? 0 : 1).map((row) => asTag(cell(row[Math.max(column, 0)]))).filter(Boolean))];
}

// Own tags, then those of the tagger that are not among them
export function withOwn(own, common) {
    const names = new Set(own.map((name) => name.toLowerCase()));
    return [...own.map((name) => [name, undefined, OWN]), ...common.filter(([name]) => !names.has(name))];
}

export class OwnTags {
    // What the tagger knows
    #common = [];
    #all = [];
    // The text as it is in the file; undefined until the file has been read
    #stored;
    #later;

    get all() {
        return this.#all;
    }

    set common(tags) {
        this.#common = tags;
        this.#merge();
    }

    #merge() {
        this.#all = withOwn(parseTags($('ownTags').value), this.#common);
    }

    mount() {
        const field = $('ownTags');
        // Until the file is read, writing could take its place
        field.disabled = true;
        $('ownTagsFile').disabled = true;
        field.addEventListener('input', () => this.#typed());
        $('settingsOpen').addEventListener('click', () => this.#read());
        $('tabSettings').addEventListener('close', () => this.#save());
        $('ownTagsFile').addEventListener('change', (event) => this.#load(event.target));
        this.#read();
    }

    #typed() {
        this.#merge();
        clearTimeout(this.#later);
        this.#later = setTimeout(() => this.#save(), 800);
    }

    // Again at each opening of the settings: another tab may have written its own
    async #read() {
        const field = $('ownTags');
        if (this.#stored !== undefined && field.value !== this.#stored) return;
        try {
            const text = (await file.read())?.text ?? '';
            // Typed meanwhile
            if (this.#stored !== undefined && field.value !== this.#stored) return;
            this.#stored = field.value = text;
            field.disabled = false;
            $('ownTagsFile').disabled = false;
            this.#merge();
        } catch (error) {
            $('ownTagsState').textContent = t('tags.readFailed', { error: error.message });
        }
    }

    async #save() {
        clearTimeout(this.#later);
        const text = $('ownTags').value;
        if (this.#stored === undefined || text === this.#stored) return;
        try {
            const response = await file.write(JSON.stringify({ text }));
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            this.#stored = text;
        } catch (error) {
            $('ownTagsState').textContent = t('tags.saveFailed', { error: error.message });
        }
    }

    // Adds the tags of a file that are not there yet
    async #load(input) {
        const [chosen] = input.files;
        if (!chosen) return;
        const field = $('ownTags');
        const known = new Set(parseTags(field.value));
        const added = tagsOfFile(chosen.name, await chosen.text()).filter((name) => !known.has(name));
        input.value = '';
        if (added.length) field.value = [field.value.trimEnd(), ...added].filter(Boolean).join('\n');
        $('ownTagsState').textContent = t('tags.added', { count: added.length });
        this.#merge();
        await this.#save();
    }
}
