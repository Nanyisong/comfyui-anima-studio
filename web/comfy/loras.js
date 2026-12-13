// What the studio's server does with LoRAs. A refusal comes back as an error with its words.

import { readAsData } from '../core/dom.js';
import { requests } from './request.js';
import { t } from '../i18n/index.js';

const BASE = '/anima-studio/loras';

const { get, post } = requests(BASE);

// A picture the page shows becomes the preview; those of a comparing live until ComfyUI restarts
export async function previewFrom(file, url) {
    const response = await fetch(url);
    if (!response.ok) throw new Error(t('loras.pictureGone'));
    return loraServer.setPreview(file, { data: await readAsData(await response.blob()) });
}

export const loraServer = {
    list: () => get('').then((data) => data.items),
    card: (file) => get('/card', { name: file }),
    save: (file, changes) => post('/save', { file, changes }),
    // `picture`: {data} of a file chosen on the page, or {picture} of one the studio drew
    setPreview: (file, picture) => post('/set-preview', { file, ...picture }),
    fetchInfo: (file) => post('/fetch', { file }),
    updates: () => post('/updates'),
    hasKey: () => get('/key').then((data) => data.set),
    setKey: (key) => post('/key', { key }).then((data) => data.set),
    folders: () => get('/folders').then((data) => data.roots),
    makeFolder: (root, parent, name) => post('/make-folder', { root, parent, name }).then((data) => data.folder),
    dropFolder: (folder) => post('/drop-folder', { folder }),
    resolve: (url) => post('/resolve', { url }),
    download: (version, root, folder) => post('/download', { version, root, folder }),
    downloads: () => get('/downloads').then((data) => data.jobs),
    cancel: (id) => post('/cancel', { id }),
    rename: (file, name) => post('/rename', { file, name }),
    move: (file, root, folder) => post('/move', { file, root, folder }),
    remove: (file) => post('/delete', { file }),
    trash: () => get('/trash').then((data) => data.items),
    restore: (root, id) => post('/restore', { root, id }),
    duplicates: () => post('/duplicates').then((data) => data.groups),
};
