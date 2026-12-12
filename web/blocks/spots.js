// The places the detailer found: shown on the picture, each with a prompt of its own.

import { element } from '../core/dom.js';
import { t } from '../i18n/index.js';

const overlap = (a, b) => {
    const side = (from) => Math.max(0, Math.min(a[from + 2], b[from + 2]) - Math.max(a[from], b[from]));
    const common = side(0) * side(1);
    const area = ([x0, y0, x1, y1]) => (x1 - x0) * (y1 - y0);
    return common / (area(a) + area(b) - common);
};

// A new search keeps what was written for the places it finds again
export const carryOver = (boxes, before = []) => boxes.map((box) => {
    const old = before.find((spot) => overlap(spot.box, box) > 0.5);
    return { box, prompt: old?.prompt ?? '', skip: old?.skip ?? false, denoise: old?.denoise ?? '' };
});

export function initSpots({ view, picture, list, getFound, onChange, onLost }) {
    const percent = (part, whole) => `${(100 * part) / whole}%`;
    // The overlay is a temporary file, gone after a restart of ComfyUI
    picture.addEventListener('error', onLost);

    function render() {
        const found = getFound();
        view.hidden = !found;
        list.replaceChildren();
        view.querySelectorAll('.spot').forEach((mark) => mark.remove());
        if (!found) return;
        picture.src = found.overlay;
        found.spots.forEach((spot, index) => {
            const [x0, y0, x1, y1] = spot.box;
            const mark = element('span', { className: 'spot', textContent: index + 1 });
            Object.assign(mark.style, {
                left: percent(x0, found.width),
                top: percent(y0, found.height),
                width: percent(x1 - x0, found.width),
                height: percent(y1 - y0, found.height),
            });
            mark.classList.toggle('skipped', spot.skip);
            view.append(mark);

            const text = element('textarea', { rows: 2, value: spot.prompt, placeholder: t('spot.promptHint') });
            const skip = element('input', { type: 'checkbox', checked: spot.skip });
            text.disabled = spot.skip;
            // Without names, so that the form does not take them for settings
            text.addEventListener('input', () => {
                spot.prompt = text.value;
                onChange();
            });
            skip.addEventListener('change', () => {
                spot.skip = text.disabled = skip.checked;
                mark.classList.toggle('skipped', skip.checked);
                onChange();
            });
            mark.addEventListener('click', () => text.focus());
            const strength = element('input', {
                type: 'number', min: 0.05, max: 1, step: 'any', value: spot.denoise ?? '', placeholder: t('spot.commonStrength'),
                className: 'spot-strength', title: t('spot.strengthHint'),
            });
            strength.addEventListener('input', () => {
                spot.denoise = strength.value;
                onChange();
            });
            const label = element('label', { className: 'check' });
            label.append(skip, t('spot.skip'));
            const row = element('div', { className: 'spot-row' });
            row.append(element('b', { textContent: index + 1 }), label, strength, text);
            list.append(row);
        });
    }

    return { render };
}
