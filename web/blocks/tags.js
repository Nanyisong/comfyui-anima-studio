import { t } from '../i18n/index.js';
// Booru tags offered while a prompt is typed.

// A tag being typed is what stands between the last comma or line break and the caret
export function fragmentAt(text, caret) {
    const before = text.slice(0, caret);
    const from = Math.max(before.lastIndexOf(','), before.lastIndexOf('\n')) + 1;
    const start = from + before.slice(from).match(/^\s*/)[0].length;
    return { start, text: before.slice(start) };
}

// The category of a tag of the user's own; the tagger has none below zero
export const OWN = -1;

// Tags that begin with the typed letters, then those with a word that does;
// the list is sorted by how often a tag is used
export function suggest(tags, typed, limit = 8) {
    const wanted = typed.toLowerCase().replaceAll('_', ' ');
    if (wanted.length < 2) return [];
    const first = [];
    const later = [];
    for (const tag of tags) {
        // Own tags may have capitals
        const name = tag[0].toLowerCase();
        if (name.startsWith(wanted)) first.push(tag);
        else if (later.length < limit && name.includes(` ${wanted}`)) later.push(tag);
        if (first.length === limit) break;
    }
    const found = [...first, ...later].slice(0, limit);
    // Nothing to offer once the only tag is written out
    return found.length === 1 && found[0][0].toLowerCase() === wanted ? [] : found;
}

// The name of a list being typed after an opening brace
export function listAt(text, caret) {
    // `{>` asks for a list too: one taken in order
    const found = text.slice(0, caret).match(/\{>?([^{}|,>\n]*)$/);
    return found && { start: caret - found[1].length, text: found[1] };
}

// Names that begin with the typed letters, then those that only hold them
export function suggestLists(names, typed) {
    const wanted = typed.trim().toLowerCase();
    const begins = (name) => name.toLowerCase().startsWith(wanted);
    return names.filter((name) => name.toLowerCase().includes(wanted)).sort((a, b) => begins(b) - begins(a));
}

// Brackets weigh words in a prompt, so those of a tag are escaped
export const asWritten = (tag) => tag.replace(/[()]/g, '\\$&');

const CHARACTER = 4;

// `tags` gives the list as it is now
export function initTags(root, tags, listNames = () => []) {
    const list = Object.assign(document.createElement('div'), { id: 'tagList', hidden: true });
    document.body.append(list);
    let field = null;
    let found = [];
    let chosen = 0;

    const hide = () => {
        list.hidden = true;
    };

    function mark() {
        [...list.children].forEach((item, index) => item.classList.toggle('chosen', index === chosen));
    }

    function accept(index) {
        const end = field.selectionStart;
        const list = listAt(field.value, end);
        if (list) {
            const brace = field.value[end] === '}' ? '' : '}';
            field.setRangeText(found[index][0] + brace, list.start, end, 'end');
        } else {
            const { start } = fragmentAt(field.value, end);
            const comma = /^\s*,/.test(field.value.slice(end)) ? '' : ', ';
            field.setRangeText(asWritten(found[index][0]) + comma, start, end, 'end');
        }
        // So that the page saves the prompt
        field.dispatchEvent(new Event('input', { bubbles: true }));
        hide();
    }

    function offer(target) {
        field = target;
        const opened = listAt(field.value, field.selectionStart);
        found = opened
            ? suggestLists(listNames(), opened.text).map((name) => [name])
            : suggest(tags(), fragmentAt(field.value, field.selectionStart).text.trim());
        chosen = 0;
        if (!found.length) {
            hide();
            return;
        }
        list.replaceChildren(...found.map(([name, count, category], index) => {
            const item = document.createElement('button');
            item.type = 'button';
            item.classList.toggle('character', category === CHARACTER);
            item.append(name, Object.assign(document.createElement('small'), {
                textContent: count === undefined ? t(category === OWN ? 'tags.own' : 'tags.list') : count >= 1000 ? `${Math.round(count / 1000)}k` : count,
            }));
            // The click must not take the focus from the prompt
            item.addEventListener('mousedown', (event) => {
                event.preventDefault();
                accept(index);
            });
            return item;
        }));
        const { left, bottom, width } = field.getBoundingClientRect();
        Object.assign(list.style, { left: `${left + scrollX}px`, top: `${bottom + scrollY + 2}px`, width: `${width}px` });
        list.hidden = false;
        mark();
    }

    root.addEventListener('input', (event) => {
        // Only what is typed: a prompt set by the page asks for nothing
        if (event.target.matches('textarea:not(#ownTags)') && !['captionResult', 'enhanceAsk', 'enhanceAskGemma'].includes(event.target.name) && event.inputType && !event.target.dataset.weighing) offer(event.target);
    });
    root.addEventListener('focusout', hide);
    root.addEventListener('keydown', (event) => {
        if (list.hidden || event.ctrlKey || event.metaKey || event.altKey) return;
        const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
        if (step) {
            chosen = (chosen + step + found.length) % found.length;
            mark();
        } else if (event.key === 'Enter' || event.key === 'Tab') {
            accept(chosen);
        } else if (event.key === 'Escape') {
            hide();
        } else {
            return;
        }
        event.preventDefault();
        event.stopPropagation();
    });
}
