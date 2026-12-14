// The picture as it is being drawn, in the place of the result until the run is over.

// How far inside the corner of the picture the button stands
const INSET = 8;

// Where the top right corner of a contained picture is: how far from those of its element
export function cornerOf({ clientWidth, clientHeight, naturalWidth, naturalHeight }) {
    if (!naturalWidth || !naturalHeight) return { top: 0, right: 0 };
    const scale = Math.min(clientWidth / naturalWidth, clientHeight / naturalHeight);
    return { top: (clientHeight - naturalHeight * scale) / 2, right: (clientWidth - naturalWidth * scale) / 2 };
}

import { $ } from '../core/dom.js';

export class LivePreview {
    #id = null;
    // A run whose preview was put away to look at something else
    #dismissed = null;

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
    }

    show(id, blob) {
        if (id === this.#dismissed) return;
        this.#release();
        this.#id = id;
        this.image.src = URL.createObjectURL(blob);
        this.#shown(true);
    }

    // Makes way for the result once that has been drawn, so that the picture before it
    // does not show in between. `listed` settles when the result has its address
    handOver(listed) {
        const last = this.image.src;
        Promise.resolve(listed)
            .then(() => $('result').decode())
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
