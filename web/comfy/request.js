// Requests to the studio's own server. A refusal comes back as an error with its words
// in the language of the page, and `code` is the key of the text.

import { t } from '../i18n/index.js';

async function answer(response) {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const failure = new Error(data.error ? t(data.error, data.params) : response.status === 404 ? t('net.restart') : `HTTP ${response.status}`);
        failure.code = data.error;
        throw failure;
    }
    return data;
}

export function requests(base) {
    return {
        get: (path, query) => fetch(`${base}${path}${query ? `?${new URLSearchParams(query)}` : ''}`).then(answer),
        post: (path, body = {}) => fetch(`${base}${path}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        }).then(answer),
    };
}
