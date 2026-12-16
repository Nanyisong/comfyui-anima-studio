// The picture as it is being drawn, in the place of the result until the run is over.

// How far inside the corner of the picture the button stands
const INSET = 8;

// Where the top right corner of a contained picture is: how far from those of its element
export function cornerOf({ clientWidth, clientHeight, naturalWidth, naturalHeight }) {
    if (!naturalWidth || !naturalHeight) return { top: 0, right: 0 };
    const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight);
    return { top: (clientHeight - naturalHeight * scale) / 2, right: (clientWidth - naturalWidth * scale) / 2 };
}

// The work areas a preview may lie on, by the tab; the others show it in the place of the result
export function hostOf({ tab, from, result, spots }) {
    // Only a run sent from the tab covers the picture being worked on there
    if (!from || tab !== from) return null;
    if (tab === 'canvas') return 'canvasBoard';
    if (result) return null;
    if (tab === 'inpaint') return 'paintStage';
    return tab === 'detail' && spots ? 'spotsView' : null;
}

import { $ } from '../core/dom.js';

export class LivePreview {
    #id = null;
    // A run whose preview was put away to look at something else
    #dismissed = null;
    // The tab the run shown was sent from
    #from = null;

    // `onStop` is told the run whose preview has the button pressed
    constructor(onStop) {
        this.image = $('preview');
        this.button = $('previewStop');
        this.image.addEventListener('load', () => this.#place());
        if (globalThis.ResizeObserver) new ResizeObserver(() => this.#place()).observe(this.image);
        this.button.addEventListener('click', () => {
            const id = this.#id;
            this.dismiss();
            onStop?.(id);
        });
        this.image.addEventListener('click', () => this.dismiss());
        // A picture chosen from the history is what is to be seen
        $('history').addEventListener('click', () => this.dismiss());
        // What is done to the preview is not done to the board under it
        for (const type of ['pointerdown', 'wheel', 'click']) $('previewBox').addEventListener(type, (event) => event.stopPropagation());
        // Another tab or view may be shown while the run goes on
        if (globalThis.MutationObserver) {
            new MutationObserver(() => this.#seat()).observe(document.body, { attributes: true, attributeFilter: ['class', 'data-tab'] });
        }
    }

    show(id, blob, from) {
        if (id === this.#dismissed) return;
        this.#release();
        this.#id = id;
        this.#from = from;
        this.image.src = URL.createObjectURL(blob);
        this.#shown(true);
        this.#seat();
    }

    // Makes way for the result once that has been drawn, so that the picture before it
    // does not show in between. `listed` settles when the result has its address, `shown` names
    // the pictures it is drawn in
    handOver(listed, shown = ['result']) {
        const last = this.image.src;
        Promise.resolve(listed)
            .then(() => Promise.allSettled(shown.map((id) => $(id).decode())))
            .catch(() => {})
            .then(() => {
                // The next run may be showing its own by now
                if (this.image.src === last) this.clear();
            });
    }

    dismiss() {
        this.#dismissed = this.#id;
        this.clear();
    }

    clear() {
        this.#release();
        this.#shown(false);
    }

    #shown(on) {
        this.image.hidden = !on;
        $('previewBox').hidden = !on;
        document.body.classList.toggle('previewing', on);
    }

    // Moves the box over the work area of its tab, or back to its own place before the result
    #seat() {
        const box = $('previewBox');
        if (!box.parentElement) return;
        const { tab } = document.body.dataset;
        const host = hostOf({
            tab, from: this.#from,
            result: document.body.classList.contains('show-result'),
            spots: !$('spotsView').hidden,
        });
        if (host) {
            if (box.parentElement !== $(host)) $(host).append(box);
        } else if (box.parentElement !== $('result').parentElement) {
            $('result').before(box);
        }
    }

    // On the picture, not on the room left around it
    #place() {
        if (!this.button.style) return;
        const { top, right } = cornerOf(this.image);
        this.button.style.top = `${top + INSET}px`;
        this.button.style.right = `${right + INSET}px`;
    }

    #release() {
        if (this.image.src?.startsWith('blob:')) URL.revokeObjectURL(this.image.src);
    }
}
