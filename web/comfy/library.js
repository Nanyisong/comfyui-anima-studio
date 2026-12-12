import { t } from '../i18n/index.js';
// What the server part of the studio answers: the pictures of the output folder and the tags.

const BASE = '/anima-studio';

export async function fetchPictures(query) {
    const response = await fetch(`${BASE}/library?${new URLSearchParams(query)}`);
    if (!response.ok) throw new Error(response.status === 404 ? t('net.restart') : `HTTP ${response.status}`);
    return response.json();
}

// 'favorite' and 'delete'
export const changePicture = (action, body) => fetch(`${BASE}/library/${action}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
});

// None without a tagger
export const fetchTags = () => fetch(`${BASE}/tags`).then((response) => (response.ok ? response.json() : []));
