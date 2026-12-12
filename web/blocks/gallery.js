// The pictures of the studio, read from the output folder: the strip under the result
// and the library.

import { changePicture, fetchPictures } from '../comfy/library.js';
import { onPicture } from '../data/fit.js';
import { readSettings } from '../data/meta.js';
import { confirmed, disarm } from '../core/confirm.js';
import { t } from '../i18n/index.js';

// Earlier versions kept the history here; its settings still serve the pictures
// that carry none of their own
const HISTORY_KEY = 'anima_studio_history';
const STRIP = 30;
const PAGE = 60;

const read = (key, fallback) => JSON.parse(localStorage.getItem(key)) ?? fallback;

export const outputUrl = (name) => {
    const at = name.lastIndexOf('/');
    return `/view?${new URLSearchParams({ filename: name.slice(at + 1), subfolder: name.slice(0, Math.max(0, at)), type: 'output' })}`;
};

// A picture as the page handles it
export function toEntry({ name, mtime, favorite, texts }, kept = new Map()) {
    const url = outputUrl(name);
    const settings = (!texts.anima_studio && kept.get(url)) || readSettings(texts)?.settings || {};
    // The version keeps the browser from showing a deleted file under a reused name
    return { name, favorite, settings, url: `${url}&v=${Math.round(mtime)}` };
}

async function fetchEntries(query) {
    const { total, items } = await fetchPictures(query);
    const kept = new Map(read(HISTORY_KEY, []).map((entry) => [entry.url, entry.settings]));
    return { total, entries: items.map((item) => toEntry(item, kept)) };
}

export function initGallery({ result, strip, library, onPick, onShow, onError, onRemoved }) {
    const { panel, grid, search, favorites, count, more, select, actions, selected, all, mark, remove } = library;
    let recent = [];
    let found = [];
    let current = null;
    // Counts the searches, so that a late answer does not cover a newer one
    let turn = 0;

    // Names picked in the library while it is in the selecting mode
    const picked = new Set();
    let selecting = false;
    let anchor = null;

    function showPicked() {
        for (const thumb of grid.children) thumb.classList.toggle('picked', picked.has(thumb.dataset.name));
        selected.textContent = t('gallery.picked', { count: picked.size });
        mark.disabled = remove.disabled = !picked.size;
        disarm(remove);
    }

    function setSelecting(on) {
        selecting = on;
        picked.clear();
        anchor = null;
        actions.hidden = !on;
        select.textContent = on ? t('gallery.cancelSelect') : t('gallery.select');
        select.setAttribute('aria-pressed', on);
        showPicked();
    }

    // With Shift everything from the last click to this one is picked
    function pick(name, shift) {
        const names = [...grid.children].map((thumb) => thumb.dataset.name);
        const [from, to] = [names.indexOf(anchor), names.indexOf(name)].sort((a, b) => a - b);
        if (shift && from >= 0) {
            for (const each of names.slice(from, to + 1)) picked.add(each);
        } else if (picked.has(name)) {
            picked.delete(name);
        } else {
            picked.add(name);
        }
        anchor = name;
        showPicked();
    }

    // One by one: the server takes a picture at a time
    async function onPicked(path, body) {
        // The marks as they were at the click: they may change while this goes on
        const names = [...picked];
        let failed = 0;
        for (const name of names) {
            const response = await changePicture(path, { name, ...body });
            if (!response.ok) failed++;
            else if (path === 'delete') onRemoved(name);
        }
        if (failed) onError(t('gallery.someFailed', { failed, total: names.length }));
        setSelecting(false);
        await refresh();
    }

    // The pictures gone through from the one that is open
    const around = () => (panel.hidden ? recent : found);

    function show(entry) {
        current = entry ?? null;
        result.hidden = !entry;
        if (entry) result.src = entry.url;
        for (const thumb of strip.children) thumb.classList.toggle('chosen', thumb.dataset.name === entry?.name);
        onShow(current);
    }

    function thumbnail(entry) {
        const thumb = Object.assign(document.createElement('img'), {
            src: `/anima-studio/library/thumb?${new URLSearchParams({ name: entry.name, v: entry.url.split('&v=')[1] })}`,
            alt: '',
            loading: 'lazy',
            title: entry.settings.seed === undefined ? entry.name : `seed ${entry.settings.seed}`,
        });
        thumb.dataset.name = entry.name;
        thumb.classList.toggle('favorite', entry.favorite);
        thumb.classList.toggle('picked', picked.has(entry.name) && !panel.hidden);
        thumb.addEventListener('click', (event) => {
            if (selecting && thumb.parentElement === grid) {
                pick(entry.name, event.shiftKey);
                return;
            }
            show(entry);
            onPick(entry);
        });
        return thumb;
    }

    async function refresh(name = current?.name) {
        try {
            recent = (await fetchEntries({ limit: STRIP })).entries;
        } catch (error) {
            onError(t('gallery.unavailable', { error: error.message }));
            return;
        }
        strip.replaceChildren(...recent.map(thumbnail));
        show(recent.find((entry) => entry.name === name) ?? recent[0]);
        // An open library keeps as much as it has shown
        if (!panel.hidden) await load(false, found.length);
    }

    // The pictures of the open library; `further` adds the next page
    async function load(further = false, atLeast = PAGE) {
        const mine = ++turn;
        const wanted = further ? PAGE : Math.max(PAGE, atLeast);
        const start = further ? found.length : 0;
        let page;
        try {
            const entries = [];
            // The server gives 200 at a time
            do {
                const query = { limit: Math.min(200, wanted - entries.length), offset: start + entries.length, query: search.value };
                if (favorites.checked) query.favorites = 1;
                page = await fetchEntries(query);
                entries.push(...page.entries);
            } while (page.entries.length && entries.length < wanted && start + entries.length < page.total);
            page = { total: page.total, entries };
        } catch (error) {
            count.textContent = t('gallery.unavailable', { error: error.message });
            return;
        }
        if (mine !== turn) return;
        found = further ? [...found, ...page.entries] : page.entries;
        const shown = new Set(found.map((entry) => entry.name));
        for (const name of picked) if (!shown.has(name)) picked.delete(name);
        if (further) grid.append(...page.entries.map(thumbnail));
        else grid.replaceChildren(...found.map(thumbnail));
        count.textContent = page.total ? t('gallery.count', { count: page.total }) : t('gallery.empty');
        more.hidden = found.length >= page.total;
        showPicked();
    }

    let typing = null;
    search.addEventListener('input', () => {
        clearTimeout(typing);
        typing = setTimeout(load, 300);
    });
    favorites.addEventListener('change', () => load());
    more.addEventListener('click', () => load(true));
    select.addEventListener('click', () => setSelecting(!selecting));
    all.addEventListener('click', () => {
        for (const thumb of grid.children) picked.add(thumb.dataset.name);
        showPicked();
    });
    mark.addEventListener('click', () => onPicked('favorite', { on: true }));
    remove.addEventListener('click', () => {
        if (confirmed(remove, t('gallery.confirmDelete', { count: picked.size }))) onPicked('delete');
    });
    // The element takes all the room there is; only the picture in it answers
    const hit = (event) => onPicture({
        width: result.clientWidth, height: result.clientHeight,
        naturalWidth: result.naturalWidth, naturalHeight: result.naturalHeight,
    }, event.offsetX, event.offsetY);
    const title = result.title;
    result.addEventListener('pointermove', (event) => {
        const over = hit(event);
        result.style.cursor = over ? '' : 'default';
        result.title = over ? title : '';
    });
    // A click made from the keyboard has no place
    result.addEventListener('click', (event) => {
        if (!event.detail || hit(event)) onPick(current);
    });
    refresh();

    return {
        current: () => current,
        find: (name) => around().find((entry) => entry.name === name),
        // The picture `step` places away, none for a picture that is not in the list
        beside(name, step) {
            const list = around();
            const at = list.findIndex((entry) => entry.name === name);
            return at < 0 ? undefined : list[at + step];
        },
        show,
        refresh,
        open() {
            panel.hidden = false;
            search.focus();
            load();
        },
        close() {
            panel.hidden = true;
            setSelecting(false);
        },
        async mark(entry) {
            await changePicture('favorite', { name: entry.name, on: !entry.favorite });
            await refresh();
        },
        async remove(entry) {
            const response = await changePicture('delete', { name: entry.name });
            if (response.ok) onRemoved(entry.name);
            else onError(t('gallery.deleteFailed'));
            await refresh();
        },
    };
}
