// Ctrl with the arrows or the wheel changes the weight of the words chosen in a prompt.

import { STEP, weigh } from '../data/weights.js';

// The fields that hold other things than prompts
const OTHER = '#ownTags, #downloadUrl';
// How far the wheel turns for one step: a notch is 100, a touchpad sends crumbs
const NOTCH = 50;

const prompt = (target) => target.matches?.('textarea') && !target.matches(OTHER) && !target.readOnly && !target.disabled;

function change(field, delta) {
    const edit = weigh(field.value, field.selectionStart, field.selectionEnd, delta);
    if (!edit) return;
    field.setSelectionRange(edit.from, edit.to);
    // The list of tags must not open for this
    field.dataset.weighing = 'true';
    // Written as typed text, so Ctrl+Z takes it back
    if (!document.execCommand('insertText', false, edit.insert)) {
        field.setRangeText(edit.insert);
        field.dispatchEvent(new Event('input', { bubbles: true }));
    }
    delete field.dataset.weighing;
    field.setSelectionRange(edit.start, edit.end);
}

export function mountWeights(root) {
    root.addEventListener('keydown', (event) => {
        const delta = { ArrowUp: STEP, ArrowDown: -STEP }[event.key];
        if (!delta || !(event.ctrlKey || event.metaKey) || event.altKey || !prompt(event.target)) return;
        event.preventDefault();
        change(event.target, delta);
    });
    // Only over the field being written in; elsewhere Ctrl and the wheel still zoom the page
    let turned = 0;
    root.addEventListener('wheel', (event) => {
        if (!(event.ctrlKey || event.metaKey) || !prompt(event.target) || event.target !== document.activeElement) return;
        event.preventDefault();
        // Lines instead of pixels (Firefox) count as a whole notch
        turned += event.deltaMode ? Math.sign(event.deltaY) * NOTCH : event.deltaY;
        if (Math.abs(turned) < NOTCH) return;
        change(event.target, turned < 0 ? STEP : -STEP);
        turned = 0;
    }, { passive: false });
}
