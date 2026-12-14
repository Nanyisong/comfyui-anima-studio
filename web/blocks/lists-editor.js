// The tab of lists for the templates, kept as a file of the ComfyUI user. What is typed
// is used at once and written down a moment later.

import { userFile } from '../comfy/userdata.js';
import { linesOf, listKey } from '../data/templates.js';
import { STARTER_LISTS } from '../data/starter-lists.js';
import { t } from '../i18n/index.js';

const stored = userFile('anima-studio-lists.json');

// Starters that came after the file may have been written. Each is added until it is
// seen in the file: an older tab may write over it. One the user removes stays removed
const LATER = ['artist', 'style'];
const settled = (name) => `anima_studio_added_${name}`;

function addLater(lists) {
    let added = false;
    for (const name of LATER) {
        if (Object.hasOwn(lists, name)) {
            localStorage.setItem(settled(name), '1');
        } else if (!localStorage.getItem(settled(name))) {
            lists[name] = STARTER_LISTS[name];
            added = true;
        }
    }
    return added;
}

// The file with the changes made here: another tab may have written its own meanwhile.
// A change is the new text of a list, or null for a removed one
export function withChanges(file, changes) {
    const result = { ...file };
    for (const [name, text] of changes) {
        if (text === null) delete result[name];
        else result[name] = text;
    }
    return result;
}

// No file yet: the starters
const readFile = async () => (await stored.read()) ?? { ...STARTER_LISTS };

const writeFile = (lists, options) => stored.write(JSON.stringify(lists, null, 1), options);

const cleanName = (name) => name.replace(/[{}|]/g, '').trim().replace(/\s+/g, ' ');

// A file larger than this is not a list of prompts
const MAX_FILE = 512 * 1024;

export function initLists({ select, add, remove, nameField, textField, count, insert, insertOrdered, load, file, onInsert, onError, onShow, onChange }) {
    let lists = {};
    let current = '';
    let loaded = false;
    let timer = null;
    let asked = null;

    const names = () => Object.keys(lists).sort((a, b) => a.localeCompare(b));

    // Lists changed here and not yet written
    const changes = new Map();
    let writing = Promise.resolve();

    const note = (...changed) => {
        for (const name of changed) changes.set(name, Object.hasOwn(lists, name) ? lists[name] : null);
    };

    // What the file holds now, shown without moving the caret of a field being typed in
    function take(file) {
        lists = withChanges(file, changes);
        if (!Object.hasOwn(lists, current) || textField.value !== lists[current]) show(current);
        else select.replaceChildren(...names().map((each) => new Option(each, each, false, each === current)));
    }

    // Reads the file, adds what was changed here and writes it back; one at a time
    function write() {
        clearTimeout(timer);
        timer = null;
        writing = writing.then(async () => {
            const batch = new Map(changes);
            try {
                const file = withChanges(await readFile(), batch);
                if (batch.size) {
                    const response = await writeFile(file);
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);
                }
                // What was typed while writing stays to be written
                for (const [name, text] of batch) if (changes.get(name) === text) changes.delete(name);
                take(file);
            } catch (error) {
                onError(t('lists.saveFailed', { error: error.message }));
            }
        });
        return writing;
    }

    function keep(...changed) {
        note(...changed);
        clearTimeout(timer);
        timer = setTimeout(write, 600);
    }

    const showCount = () => {
        count.textContent = current ? t('lists.count', { count: linesOf(textField.value).length }) : '';
    };

    function show(name) {
        current = Object.hasOwn(lists, name) ? name : names()[0] ?? '';
        select.replaceChildren(...names().map((each) => new Option(each, each)));
        select.value = current;
        nameField.value = current;
        textField.value = lists[current] ?? '';
        for (const part of [select, remove, nameField, textField, insert, insertOrdered]) part.disabled = !current;
        add.disabled = load.disabled = !loaded;
        unask();
        showCount();
        onShow?.(current);
    }

    function unask() {
        clearTimeout(asked);
        asked = null;
        remove.textContent = t('common.delete');
    }

    select.addEventListener('change', () => show(select.value));
    textField.addEventListener('input', () => {
        lists[current] = textField.value;
        showCount();
        keep(current);
        onChange?.();
    });
    nameField.addEventListener('change', () => {
        const name = cleanName(nameField.value);
        const taken = Object.keys(lists).some((each) => each !== current && listKey(each) === listKey(name));
        if (!name || taken) {
            if (taken) onError(t('lists.taken', { name }));
            nameField.value = current;
            return;
        }
        const before = current;
        const text = lists[before];
        delete lists[before];
        lists[name] = text;
        show(name);
        keep(before, name);
    });
    // The fields stand in the form of the page: Enter must not start a generation
    nameField.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter') return;
        event.preventDefault();
        nameField.blur();
    });
    add.addEventListener('click', () => {
        let number = 1;
        while (Object.hasOwn(lists, t('lists.newName', { n: number }))) number++;
        lists[t('lists.newName', { n: number })] = '';
        show(t('lists.newName', { n: number }));
        keep(current);
        nameField.select();
    });
    // A second click confirms, in place of a popup
    remove.addEventListener('click', () => {
        if (!asked) {
            remove.textContent = t('common.confirmDelete');
            asked = setTimeout(unask, 3000);
            return;
        }
        if (LATER.includes(current)) localStorage.setItem(settled(current), '1');
        const gone = current;
        delete lists[gone];
        show('');
        note(gone);
        write();
    });
    insert.addEventListener('click', () => onInsert(`{${current}}`));
    insertOrdered.addEventListener('click', () => onInsert(`{>${current}}`));

    // A file becomes a list of its own, named after it: nothing written before is replaced
    load.addEventListener('click', () => file.click());
    file.addEventListener('change', async () => {
        const [chosen] = file.files;
        // The same file can be chosen again
        file.value = '';
        if (!chosen) return;
        if (chosen.size > MAX_FILE) {
            onError(t('lists.tooLarge', { name: chosen.name }));
            return;
        }
        const text = (await chosen.text()).replace(/\r\n?/g, '\n');
        const base = cleanName(chosen.name.replace(/\.[^.]*$/, '').replace(/^>+/, '')) || t('lists.newName', { n: 1 });
        const taken = (name) => Object.keys(lists).some((each) => listKey(each) === listKey(name));
        let name = base;
        for (let number = 2; taken(name); number++) name = `${base} ${number}`;
        lists[name] = text;
        show(name);
        keep(name);
    });
    // The page may be closing: no time to read the file first, which was read when it came into view
    addEventListener('pagehide', () => {
        // A request that outlives the page may carry 64 KiB at most
        if (changes.size) writeFile(lists, { keepalive: new Blob([JSON.stringify(lists, null, 1)]).size < 60000 });
    });
    document.addEventListener('visibilitychange', () => {
        if (loaded) write();
    });

    show('');
    readFile().then((file) => {
        lists = { ...file };
        loaded = true;
        if (addLater(lists)) keep(...LATER);
        show('');
    }).catch((error) => onError(t('lists.readFailed', { error: error.message })));

    // Lines taken out and put back from outside, such as by the check of a list
    function drop(name, line) {
        if (!Object.hasOwn(lists, name)) return -1;
        const rows = lists[name].split('\n');
        const at = rows.findIndex((row) => row.trim() === line);
        if (at < 0) return -1;
        rows.splice(at, 1);
        lists[name] = rows.join('\n');
        show(current);
        keep(name);
        return at;
    }

    function restore(name, line, at) {
        if (!Object.hasOwn(lists, name)) return;
        const rows = lists[name].split('\n');
        rows.splice(at, 0, line);
        lists[name] = rows.join('\n');
        show(current);
        keep(name);
    }

    return { all: () => lists, names, current: () => current, drop, restore };
}
