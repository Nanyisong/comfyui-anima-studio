// What the studio's server says of the files it needs, and its downloads of them.

import { requests } from './request.js';

const { get, post } = requests('/anima-studio/components');

export const componentServer = {
    // { items: [{ id, role, file, size, required, present }], jobs: [{ id, state, done, total, error }] }
    list: () => get(''),
    download: (id) => post('/download', { id }),
    cancel: (id) => post('/cancel', { id }),
};
