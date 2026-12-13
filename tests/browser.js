// As much of a browser as the modules under test touch. Import before anything of the page.
import './language.js';


const storage = () => {
    const kept = new Map();
    return {
        getItem: (key) => kept.get(key) ?? null,
        setItem: (key, value) => kept.set(key, String(value)),
        clear: () => kept.clear(),
    };
};

// An element that takes whatever is written to it and remembers its listeners
export function fakeElement(properties = {}) {
    const listeners = {};
    return {
        hidden: false, textContent: '', value: '', checked: false, disabled: false, dataset: {}, children: [],
        classList: { toggle() {}, add() {}, remove() {} },
        addEventListener: (type, listener) => (listeners[type] ??= []).push(listener),
        fire: (type, event = {}) => listeners[type]?.forEach((listener) => listener(event)),
        setAttribute() {},
        append() {},
        style: {},
        getContext: () => new Proxy({}, { get: (made, name) => made[name] ?? (() => {}), set: (made, name, value) => { made[name] = value; return true; } }),
        replaceChildren() {},
        querySelector: () => fakeElement(),
        querySelectorAll: () => [],
        ...properties,
    };
}

let elements = new Map();

// The element of an id, the same one every time
export const byId = (id) => {
    if (!elements.has(id)) elements.set(id, fakeElement({ id }));
    return elements.get(id);
};

globalThis.Option = function Option(textContent, value) { return fakeElement({ textContent, value }); };
globalThis.localStorage = storage();
globalThis.sessionStorage = storage();
globalThis.document = Object.assign(fakeElement(), { getElementById: byId, createElement: () => fakeElement(), body: fakeElement() });

export function reset() {
    elements = new Map();
    localStorage.clear();
}

// Answers requests by the start of their address and remembers what was asked
export function server(routes) {
    const asked = [];
    globalThis.fetch = async (url, options = {}) => {
        asked.push({ url, method: options.method ?? 'GET', body: options.body });
        const route = Object.keys(routes).find((start) => url.startsWith(start));
        const [status, body] = route ? routes[route](url, options) : [404, {}];
        return { ok: status < 300, status, json: async () => body, blob: async () => body };
    };
    return asked;
}
