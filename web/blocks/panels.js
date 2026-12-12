// The drawers of the studio, tied to the elements of the page: the queue and the gallery.

import { loadPending } from '../comfy/pending.js';
import { $ } from '../core/dom.js';
import { initGallery } from './gallery.js';
import { initQueue } from './queue.js';

// The runs of the page that wait, and how to take them back
export function mountQueue(studio) {
    // The drawer lies over the button that opened it, so it closes itself
    $('queueClose').addEventListener('click', () => $('queueToggle').click());
    studio.queue = initQueue({
        panel: $('queue'),
        toggle: $('queueToggle'),
        list: $('queueList'),
        getQueue: () => studio.api.queue(),
        getPending: loadPending,
        onRemove: (row) => studio.reports.cancel(row),
        getOpen: () => studio.values.queueShown,
        setOpen: (open) => {
            studio.values.queueShown = open;
            studio.settings.store();
        },
    });
    studio.queue.refresh();
}

// The strip under the result and the library
export function mountGallery(studio) {
    studio.gallery = initGallery({
        onRemoved: (name) => studio.page('generate').grid.removed(name),
        result: $('result'),
        strip: $('history'),
        library: {
            panel: $('library'),
            grid: $('libraryGrid'),
            search: $('librarySearch'),
            favorites: $('libraryFavorites'),
            count: $('libraryCount'),
            more: $('libraryMore'),
            select: $('librarySelect'),
            actions: $('libraryActions'),
            selected: $('librarySelected'),
            all: $('libraryAll'),
            mark: $('libraryMark'),
            remove: $('libraryRemove'),
        },
        onPick: (entry, event) => {
            studio.stage.result();
            studio.menu.open(entry, event);
        },
        onShow: (entry) => studio.menu.show(entry),
        onError: (text) => studio.status(text),
    });
    $('openLibrary').addEventListener('click', () => studio.gallery.open());
    $('libraryClose').addEventListener('click', () => studio.gallery.close());
    document.addEventListener('keydown', (event) => {
        // The first Escape closes the menu, the next one the library
        if (event.key === 'Escape' && !$('pictureMenu').matches(':popover-open')) studio.gallery.close();
    });
}
