// A JSON file of the ComfyUI user.

export function userFile(name) {
    const url = `/userdata/${name}`;
    return {
        // undefined while there is no such file
        async read() {
            const response = await fetch(url);
            if (response.status === 404) return undefined;
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            return response.json();
        },
        write: (body, options) => fetch(`${url}?overwrite=true`, { method: 'POST', body, ...options }),
    };
}
