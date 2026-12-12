import { t } from '../i18n/index.js';
// The widths of the columns: each has an edge that can be dragged, or moved with the arrows.
// A double press gives the width back.

// What is dragged, the column it belongs to, and which way it grows when the edge goes right
export const COLUMNS = {
    bar: { panel: '#tabs', grows: 1, min: 140, max: 320, title: t('resize.bar') },
    form: { panel: '#form', grows: 1, min: 300, max: 720, title: t('resize.form') },
    films: { panel: '#films', grows: -1, min: 200, max: 560, title: t('resize.films') },
    // The queue takes the place of the history and is as wide: one width for both
    queue: { panel: '#queue', saves: 'films', grows: -1, min: 200, max: 560, title: t('resize.films') },
    card: { panel: '#loraCard', grows: -1, min: 300, max: 720, title: t('resize.card') },
};

const STEP_PX = 16;

// The width after the edge has moved `moved` pixels to the right
export function widthAfter(start, moved, { grows, min, max }) {
    return Math.round(Math.min(max, Math.max(min, start + grows * moved)));
}

// Every column goes back to the width it began with
export function resetWidths(studio) {
    studio.values.widths = {};
    for (const name of Object.keys(COLUMNS)) document.documentElement.style.removeProperty(`--${name}`);
    studio.settings.store();
    window.dispatchEvent(new Event('resize'));
}

export function mountResizing(studio) {
    const { values } = studio;
    const style = document.documentElement.style;
    for (const [name, width] of Object.entries(values.widths)) {
        if (COLUMNS[name] && Number.isFinite(width)) style.setProperty(`--${name}`, `${width}px`);
    }
    const widthOf = (column) => document.querySelector(column.panel).getBoundingClientRect().width;
    // Whatever measures its own size is told to look again
    const keep = () => {
        studio.settings.store();
        window.dispatchEvent(new Event('resize'));
    };
    for (const [name, column] of Object.entries(COLUMNS)) {
        const handle = document.createElement('div');
        handle.className = 'resize';
        handle.dataset.resize = name;
        handle.tabIndex = 0;
        handle.title = t('resize.hint', { title: column.title });
        handle.setAttribute('role', 'separator');
        handle.setAttribute('aria-orientation', 'vertical');
        handle.setAttribute('aria-label', column.title);
        const kept = column.saves ?? name;
        const set = (width) => {
            values.widths = { ...values.widths, [kept]: width };
            style.setProperty(`--${kept}`, `${width}px`);
        };
        handle.addEventListener('pointerdown', (down) => {
            if (down.button !== 0) return;
            down.preventDefault();
            const start = widthOf(column);
            const move = (event) => set(widthAfter(start, event.clientX - down.clientX, column));
            handle.setPointerCapture(down.pointerId);
            handle.addEventListener('pointermove', move);
            handle.addEventListener('lostpointercapture', () => {
                handle.removeEventListener('pointermove', move);
                keep();
            }, { once: true });
        });
        handle.addEventListener('keydown', (event) => {
            const moved = { ArrowLeft: -STEP_PX, ArrowRight: STEP_PX }[event.key];
            if (!moved) return;
            event.preventDefault();
            set(widthAfter(widthOf(column), moved, column));
            keep();
        });
        handle.addEventListener('dblclick', () => {
            const { [kept]: gone, ...rest } = values.widths;
            values.widths = rest;
            style.removeProperty(`--${kept}`);
            keep();
        });
        document.body.append(handle);
    }
}
