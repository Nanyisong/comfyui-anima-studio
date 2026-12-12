// The "from a file" tab: shows what a picture was made with and puts it into the page.

import { $, element } from '../core/dom.js';
import { pictureTexts, readSettings } from '../data/meta.js';
import { Page } from './page.js';
import { t } from '../i18n/index.js';

const ROWS = [
    ['prompt', t('gen.prompt')], ['negative', t('file.negative')], ['model', t('common.model')], ['loras', 'LoRA'], ['turboLora', 'Turbo'],
    ['seed', 'Seed'], ['steps', t('common.steps')], ['cfg', 'CFG'], ['sampler', t('gen.sampler')], ['scheduler', t('gen.scheduler')],
];

const written = (name, value) => {
    if (name !== 'loras') return String(value);
    return value.filter((lora) => lora.active !== false).map((lora) => `${lora.name} × ${lora.strength}`).join(', ');
};

export class FilePage extends Page {
    // What the last picture was made with
    #found = null;

    constructor(studio) {
        super(studio, 'file', 'tabFile');
    }

    mount() {
        const [drop, input, buttons] = [$('fileDrop'), $('fileInput'), $('fileButtons')];
        input.addEventListener('change', () => {
            const [file] = input.files;
            if (file) this.#read(file);
            input.value = '';
        });
        drop.addEventListener('dragover', (event) => event.preventDefault());
        drop.addEventListener('drop', (event) => {
            event.preventDefault();
            const [file] = event.dataTransfer.files;
            if (file) this.#read(file);
        });
        buttons.querySelector('[data-take="all"]').addEventListener('click', () => {
            this.studio.page('generate').applySnapshot(this.#found.settings);
            this.studio.showTab('generate');
        });
        buttons.querySelector('[data-take="prompt"]').addEventListener('click', () => this.studio.setPrompts(this.#found.settings));
    }

    async #read(file) {
        this.#found = readSettings(pictureTexts(await file.arrayBuffer()));
        const preview = $('filePreview');
        URL.revokeObjectURL(preview.src);
        preview.src = URL.createObjectURL(file);
        preview.hidden = false;
        $('fileButtons').hidden = !this.#found;
        if (!this.#found) {
            $('fileInfo').replaceChildren(element('p', {
                textContent: t('file.noPrompt'),
            }));
            return;
        }
        const { from, settings } = this.#found;
        const rows = ROWS.flatMap(([name, label]) => {
            if (name === 'turboLora' && !settings.turbo) return [];
            const value = settings[name] === undefined ? '' : written(name, settings[name]);
            return value ? [element('dt', { textContent: label }), element('dd', { textContent: value })] : [];
        });
        const list = element('dl');
        list.append(...rows);
        $('fileInfo').replaceChildren(element('p', { textContent: t('file.from', { source: from }) }), list);
    }
}
