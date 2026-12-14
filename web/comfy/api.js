// Everything the page asks of ComfyUI itself.

export const UPLOAD_FOLDER = 'anima-studio';

export const viewUrl = (file) => {
    const [subfolder, filename] = file.includes('/') ? file.split('/') : ['', file];
    return `/view?${new URLSearchParams({ filename, subfolder, type: 'input' })}`;
};

export const imageUrl = ({ filename, subfolder, type }) => `/view?${new URLSearchParams({ filename, subfolder, type })}`;

// A file ComfyUI serves, null if there is none
export async function fetchFile(url) {
    const response = await fetch(url);
    return response.ok ? response.blob() : null;
}

// Puts the picture into ComfyUI's input folder, where LoadImage reads it from
export async function upload(blob, name) {
    const { width, height } = await createImageBitmap(blob);
    const body = new FormData();
    body.append('image', blob, name);
    body.append('subfolder', UPLOAD_FOLDER);
    const response = await fetch('/upload/image', { method: 'POST', body });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const saved = await response.json();
    return { file: [saved.subfolder, saved.name].filter(Boolean).join('/'), width, height };
}

// The picture inside a binary message of ComfyUI: its kind (1, a preview), the format
// (1 JPEG, 2 PNG), then the file
export function previewOf(data) {
    if (data.byteLength <= 8) return null;
    const head = new DataView(data);
    if (head.getUint32(0) !== 1) return null;
    return new Blob([data.slice(8)], { type: head.getUint32(4) === 2 ? 'image/png' : 'image/jpeg' });
}

export class ComfyApi {
    constructor(clientId) {
        this.clientId = clientId;
    }

    post(url, body) {
        return fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    }

    // The values ComfyUI offers for an input of a node; throws if there is no such node
    async options(nodeClass, input) {
        const info = await (await fetch(`/object_info/${encodeURIComponent(nodeClass)}`)).json();
        const { required, optional } = info[nodeClass].input;
        const spec = { ...required, ...optional }[input];
        return Array.isArray(spec[0]) ? spec[0] : spec[1].options;
    }

    // What a run has brought, undefined while it has not finished
    async history(id) {
        return (await (await fetch(`/history/${id}`)).json())[id];
    }

    // The runs being drawn and waiting
    async queue() {
        return (await fetch('/queue')).json();
    }

    // Their ids
    async queued() {
        const queue = await this.queue();
        return new Set([...queue.queue_running, ...queue.queue_pending].map((item) => item[1]));
    }

    interrupt(id) {
        return this.post('/interrupt', { prompt_id: id });
    }

    unqueue(ids) {
        return this.post('/queue', { delete: ids });
    }

    // Reconnects for as long as the page lives
    connect(onMessage, onOpen, onPreview) {
        const socket = new WebSocket(`${location.protocol.replace('http', 'ws')}//${location.host}/ws?clientId=${this.clientId}`);
        // Read at once: a picture read later could come after the result it preceded
        socket.binaryType = 'arraybuffer';
        socket.addEventListener('message', ({ data }) => {
            if (typeof data === 'string') return onMessage(JSON.parse(data));
            const picture = previewOf(data);
            if (picture) onPreview?.(picture);
        });
        socket.addEventListener('open', onOpen);
        socket.addEventListener('close', () => setTimeout(() => this.connect(onMessage, onOpen, onPreview), 2000));
    }
}
