// The keys of an opened picture, by their place on the keyboard: they work in any layout
const KEYS = { KeyF: 'favorite', Delete: 'delete' };

// What can be done with a picture: in the row under the one on screen and under the one
// opened over the whole window.

import { viewUrl } from '../comfy/api.js';
import { confirmed, disarm } from '../core/confirm.js';
import { $ } from '../core/dom.js';
import { initBeforeAfter } from './compare.js';
import { initZoom } from './zoom.js';
import { t } from '../i18n/index.js';

export class PictureViewer {
    // The picture opened over the window; a new result may replace the one on screen
    #picked = null;
    // The picture that before and after is shown of
    #compared = null;
    #beforeAfter;
    #zoom;

    constructor(studio) {
        this.studio = studio;
        this.dialog = $('viewer');
        this.image = $('viewerImage');
        this.row = $('viewerActions');
        this.bar = $('pictureActions');
        // The same buttons as under the picture on screen
        this.row.replaceChildren(...[...this.bar.children].map((child) => child.cloneNode(true)));
        for (const [code, action] of Object.entries(KEYS)) {
            this.row.querySelector(`[data-action="${action}"]`).title = code.replace('Key', '');
        }
        this.#zoom = initZoom({ root: this.dialog, stage: $('viewerStage'), image: this.image });
        this.#beforeAfter = initBeforeAfter({
            panel: $('compare'),
            stage: $('compareStage'),
            before: $('compareBefore'),
            after: $('compareAfter'),
            slider: $('compareSlider'),
            full: $('compareFull'),
            close: $('compareClose'),
            onError: (text) => studio.status(text),
            onChange: () => this.#markCompare(),
        });
        this.row.addEventListener('click', (event) => this.#chosen(event, this.#picked));
        this.bar.addEventListener('click', (event) => this.#chosen(event, studio.gallery.current()));
        $('viewerClose').addEventListener('click', () => this.dialog.close());
        $('viewerPrevious').addEventListener('click', () => this.#step(-1));
        $('viewerNext').addEventListener('click', () => this.#step(1));
        this.dialog.addEventListener('keydown', (event) => this.#key(event));
        // A click beside the picture closes
        $('viewerStage').addEventListener('click', ({ target, currentTarget }) => {
            if (target === currentTarget) this.dialog.close();
        });
    }

    // Before and after of any two pictures
    compare(before, after) {
        this.#beforeAfter.open(before, after);
    }

    closeCompare() {
        if (this.#beforeAfter.shown()) this.#beforeAfter.close();
    }

    #markCompare() {
        this.bar.querySelector('[data-action="compare"]').setAttribute('aria-pressed', this.#beforeAfter.shown());
    }

    // Before and after takes the place of the picture; asked again, it gives the place back
    #compare(entry) {
        const { studio } = this;
        if (this.#beforeAfter.shown() && this.#compared === entry.name) {
            this.closeCompare();
            return;
        }
        // A picture of the library or of a grid may not be the one on screen
        studio.gallery.show(entry);
        studio.stage.result();
        this.#compared = entry.name;
        this.#beforeAfter.open(viewUrl(entry.settings.source), entry.url);
    }

    // The row under the picture on screen
    show(entry) {
        if (entry?.name !== this.#compared) this.closeCompare();
        this.bar.hidden = !entry;
        if (entry) this.#suit(this.bar, entry);
    }

    // Which actions the picture allows
    #suit(root, entry) {
        const item = (action) => root.querySelector(`[data-action="${action}"]`);
        item('control').disabled = this.studio.fields.controlOn.disabled;
        item('reference').hidden = this.studio.fields.refOn.disabled;
        item('compare').hidden = !entry.settings.source;
        item('template').hidden = !entry.settings.template;
        disarm(item('delete'));
        item('restore').disabled = !Object.keys(entry.settings).length;
        item('favorite').textContent = entry.favorite ? t('picture.unfavorite') : t('picture.favorite');
    }

    open(entry) {
        this.#fill(entry);
        this.dialog.showModal();
    }

    // The arrows walk, the others press their buttons, so that a delete asks twice as with those
    #key(event) {
        const { key, code, ctrlKey, metaKey, altKey, repeat } = event;
        const by = { ArrowLeft: -1, ArrowRight: 1 }[key];
        if (by) {
            event.preventDefault?.();
            this.#step(by);
            return;
        }
        // Held down or with a modifier, a key means something else
        if (!KEYS[code] || repeat || ctrlKey || metaKey || altKey) return;
        this.row.querySelector(`[data-action="${KEYS[code]}"]`).click();
    }

    #fill(entry) {
        const { gallery } = this.studio;
        this.#picked = entry;
        this.#zoom.reset();
        this.image.src = entry.url;
        $('viewerPrevious').hidden = !gallery.beside(entry.name, -1);
        $('viewerNext').hidden = !gallery.beside(entry.name, 1);
        this.#suit(this.row, entry);
    }

    // The neighbour in the strip, or in the library when that is open
    #step(by) {
        const next = this.studio.gallery.beside(this.#picked.name, by);
        if (!next) return;
        this.studio.gallery.show(next);
        this.#fill(next);
    }

    #chosen({ target }, entry) {
        const { action } = target.dataset;
        if (!action) return;
        if (action === 'delete' && !confirmed(target, t('common.confirmDelete'))) return;
        // These two change the picture and stay with it; everything else leads away
        if (!['favorite', 'delete'].includes(action)) {
            this.dialog.close();
            this.studio.gallery.close();
        }
        this.#actions[action]?.(entry);
    }

    async #favorite(entry) {
        const { gallery } = this.studio;
        await gallery.mark(entry);
        if (this.dialog.open) this.#fill(gallery.find(entry.name) ?? { ...entry, favorite: !entry.favorite });
    }

    // The next picture takes the place of the deleted one
    async #delete(entry) {
        const { gallery } = this.studio;
        const next = gallery.beside(entry.name, 1) ?? gallery.beside(entry.name, -1);
        await gallery.remove(entry);
        if (!this.dialog.open || gallery.find(entry.name)) return;
        if (!next) {
            this.dialog.close();
            return;
        }
        gallery.show(next);
        this.#fill(next);
    }

    // Each takes the entry of the picture
    get #actions() {
        const { studio } = this;
        const taken = (tab) => (entry) => studio.take(tab, entry);
        return {
            restore: ({ settings }) => studio.page('generate').applySnapshot(settings),
            template: ({ settings: { template } }) => {
                studio.page('generate').apply(template);
                studio.status(t('picture.templateTaken'));
            },
            favorite: (entry) => this.#favorite(entry),
            compare: (entry) => this.#compare(entry),
            delete: (entry) => this.#delete(entry),
            i2i: taken('i2i'),
            upscale: taken('upscale'),
            detail: taken('detail'),
            inpaint: taken('inpaint'),
            canvas: taken('canvas'),
            caption: taken('caption'),
            reference: (entry) => {
                studio.showTab('generate');
                return studio.page('generate').reference.take(entry.url);
            },
            control: (entry) => {
                studio.showTab('generate');
                return studio.page('generate').control.take(entry.url);
            },
        };
    }
}
