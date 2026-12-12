// What can be done with a picture: in its menu and in the row under the one on screen.

import { viewUrl } from '../comfy/api.js';
import { confirmed, disarm } from '../core/confirm.js';
import { $ } from '../core/dom.js';
import { initBeforeAfter } from './compare.js';
import { t } from '../i18n/index.js';

export class PictureMenu {
    // The picture the menu was opened on; a new result may replace the one on screen
    #picked = null;
    // The picture that before and after is shown of
    #compared = null;
    #beforeAfter;

    constructor(studio) {
        this.studio = studio;
        this.menu = $('pictureMenu');
        this.bar = $('pictureActions');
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
        this.menu.addEventListener('click', (event) => this.#chosen(event, this.#picked));
        this.bar.addEventListener('click', (event) => this.#chosen(event, studio.gallery.current()));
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
        item('compare').hidden = !entry.settings.source;
        item('template').hidden = !entry.settings.template;
        disarm(item('delete'));
        item('restore').disabled = !Object.keys(entry.settings).length;
        item('favorite').textContent = entry.favorite ? t('picture.unfavorite') : t('picture.favorite');
    }

    open(entry, { clientX, clientY }) {
        this.#picked = entry;
        const { menu } = this;
        menu.querySelector('a').href = entry.url;
        this.#suit(menu, entry);
        menu.showPopover();
        // Kept inside the window
        const { width, height } = menu.getBoundingClientRect();
        menu.style.left = `${Math.max(0, Math.min(clientX, innerWidth - width - 8))}px`;
        menu.style.top = `${Math.max(0, Math.min(clientY, innerHeight - height - 8))}px`;
    }

    #chosen({ target }, entry) {
        const { action } = target.dataset;
        if (!action && !target.href) return;
        if (action === 'delete' && !confirmed(target, t('common.confirmDelete'))) return;
        this.menu.hidePopover();
        // Everything else leads away from the library
        if (action && !['favorite', 'delete'].includes(action)) this.studio.gallery.close();
        this.#actions[action]?.(entry);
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
            favorite: (entry) => studio.gallery.mark(entry),
            compare: (entry) => this.#compare(entry),
            delete: (entry) => studio.gallery.remove(entry),
            upscale: taken('upscale'),
            detail: taken('detail'),
            inpaint: taken('inpaint'),
            caption: taken('caption'),
            control: (entry) => {
                studio.showTab('generate');
                return studio.page('generate').control.take(entry.url);
            },
        };
    }
}
