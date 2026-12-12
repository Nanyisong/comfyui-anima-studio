// The cards of the check of a list.

import { element } from '../core/dom.js';
import { t } from '../i18n/index.js';

// Beyond this many cards the buttons are also under them, to save the way back up
export const MANY_CARDS = 20;

// `describe` tells what a card shows: { dimmed, actions: [[text, run]] }; `previous`, `next`
// and `close` are a button or several, the ones under the cards among them
export function initCheckView({ view, title, cells, footer, previous, next, close, getCheck, describe, onPage, onClose, onPick }) {
    const [buttons, forward, away] = [previous, next, close].map((each) => [].concat(each));
    function render() {
        const check = getCheck();
        view.hidden = !check;
        if (!check) return;
        const last = check.from + check.size;
        title.textContent = t('check.range', { title: check.title, from: check.from + 1, to: Math.min(last, check.total), total: check.total });
        for (const button of buttons) button.disabled = check.from === 0;
        for (const button of forward) button.disabled = last >= check.total;
        footer.hidden = check.cells.length <= MANY_CARDS;
        cells.replaceChildren(...check.cells.map((cell, index) => {
            const { dimmed, actions } = describe(cell, index);
            const box = element('figure', { className: dimmed ? 'dimmed' : '' });
            const picture = cell.url
                ? element('img', { src: cell.url, alt: cell.label })
                : element('div', { textContent: '…' });
            if (cell.url) picture.addEventListener('click', (event) => onPick(cell, event));
            const caption = element('figcaption', { textContent: cell.label.replace(/\\([()])/g, '$1'), title: cell.label });
            box.append(picture, caption, ...actions.map(([text, run]) => {
                const button = element('button', { type: 'button', textContent: text });
                button.addEventListener('click', run);
                return button;
            }));
            return box;
        }));
    }

    for (const button of buttons) button.addEventListener('click', () => onPage(-1));
    for (const button of forward) button.addEventListener('click', () => onPage(1));
    for (const button of away) button.addEventListener('click', onClose);
    return { render };
}
