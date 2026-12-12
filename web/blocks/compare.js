import { t } from '../i18n/index.js';
// Comparing pictures: a grid of variants, and before against after a rework.

export function initGridView({ view, title, cells, close, getGrid, onClose, onPick }) {
    function render() {
        const grid = getGrid();
        view.hidden = !grid;
        if (!grid) return;
        title.textContent = t('grid.title', { title: grid.title });
        cells.replaceChildren(...grid.cells.map(({ label, entry }) => {
            const cell = document.createElement('figure');
            const picture = entry
                ? Object.assign(document.createElement('img'), { src: entry.url, alt: label })
                : Object.assign(document.createElement('div'), { textContent: '…' });
            if (entry) picture.addEventListener('click', (event) => onPick(entry, event));
            cell.append(picture, Object.assign(document.createElement('figcaption'), { textContent: label }));
            return cell;
        }));
    }

    close.addEventListener('click', onClose);
    return { render };
}

export function initBeforeAfter({ panel, stage, before, after, slider, full, close, onError, onChange }) {
    const split = () => {
        after.style.clipPath = `inset(0 0 0 ${slider.value}%)`;
        stage.style.setProperty('--split', `${slider.value}%`);
    };
    // Shown in the window, or pixel for pixel with scrolling. The width goes to the box,
    // so that the slider is as wide as the picture
    const size = () => {
        const { naturalWidth: width, naturalHeight: height } = after;
        if (!width) return;
        const box = stage.parentElement;
        box.style.width = full.checked ? `${width}px` : `min(100%, calc((100vh - var(--below)) * ${width / height}))`;
        box.classList.toggle('full', full.checked);
        stage.style.aspectRatio = `${width} / ${height}`;
    };
    // The border can be dragged on the picture itself
    const drag = (event) => {
        const { left, width } = stage.getBoundingClientRect();
        slider.value = (100 * (event.clientX - left)) / width;
        split();
    };
    stage.addEventListener('pointerdown', (event) => {
        if (event.button !== 0) return;
        stage.setPointerCapture(event.pointerId);
        drag(event);
    });
    stage.addEventListener('pointermove', (event) => stage.hasPointerCapture(event.pointerId) && drag(event));
    const hide = () => {
        panel.hidden = true;
        onChange();
    };

    slider.addEventListener('input', split);
    full.addEventListener('change', size);
    after.addEventListener('load', size);
    before.addEventListener('error', () => {
        if (panel.hidden) return;
        hide();
        onError(t('compare.sourceGone'));
    });
    close.addEventListener('click', hide);
    document.addEventListener('keydown', (event) => event.key === 'Escape' && hide());

    return {
        open(sourceUrl, resultUrl) {
            before.src = sourceUrl;
            after.src = resultUrl;
            slider.value = 50;
            full.checked = false;
            panel.hidden = false;
            size();
            split();
            onChange();
        },
        close: hide,
        shown: () => !panel.hidden,
    };
}
