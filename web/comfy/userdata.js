// A JSON file of the ComfyUI user.

// With --multi-user ComfyUI wants to be told who asks: its own page keeps that here
function asUser() {
    const user = globalThis.localStorage?.getItem('Comfy.userId');
    return user ? { headers: { 'Comfy-User': user } } : {};
}

export function userFile(name) {
    const url = `/userdata/${name}`;
    return {
        // undefined while there is no such file
        async read() {
            // ComfyUI says nothing about caching and the write goes to another address, so
            // the browser would hand out the file as it was before the last writes
            const response = await fetch(url, { ...asUser(), cache: 'no-store' });
            if (response.status === 404) return undefined;
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        },
        write: (body, options) => fetch(`${url}?overwrite=true`, { method: 'POST', body, ...asUser(), ...options }),
    };
}
