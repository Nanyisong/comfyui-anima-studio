// Work on the list of LoRAs that needs no screen: what the library shows, and keeping
// the choices of the studio true to renamed and deleted files.

const ORDERS = {
    title: (a, b) => a.title.localeCompare(b.title),
    new: (a, b) => b.mtime - a.mtime,
    size: (a, b) => b.size - a.size,
};

// The folder '*' is every folder, '' the root itself, any other one with all inside it
export function libraryView(items, { query = '', base = '', folder = '*', tag = '', favorite = false, sort = 'title' }) {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return items.filter((item) => {
        if ((base && item.base !== base) || (folder !== '*' && !inFolder(item, folder))) return false;
        if ((tag && !item.tags.includes(tag)) || (favorite && !item.favorite)) return false;
        const text = [item.name, item.title, ...item.tags, ...item.words].join('\n').toLowerCase();
        return words.every((word) => text.includes(word));
    }).sort(ORDERS[sort] ?? ORDERS.title);
}

const inFolder = (item, folder) => item.folder === folder || (folder !== '' && item.folder.startsWith(`${folder}/`));

// The folders as a tree, empty ones too: `paths` are those on the disk. `count` is how
// many LoRAs lie in a folder and inside it
export function folderTree(paths, items) {
    const root = { path: '', name: '', count: items.length, children: [] };
    const known = new Map([['', root]]);
    const node = (path) => {
        if (known.has(path)) return known.get(path);
        const cut = path.lastIndexOf('/');
        const made = { path, name: path.slice(cut + 1), count: 0, children: [] };
        known.set(path, made);
        node(path.slice(0, Math.max(cut, 0))).children.push(made);
        return made;
    };
    for (const path of paths) node(path);
    for (const item of items) {
        const pieces = item.folder ? item.folder.split('/') : [];
        pieces.forEach((_, i) => node(pieces.slice(0, i + 1).join('/')).count++);
    }
    for (const each of known.values()) each.children.sort((a, b) => a.name.localeCompare(b.name));
    return root;
}

// The links typed or pasted: whatever starts like an address, each once
export const linksOf = (text) => [...new Set(text.split(/\s+/).filter((word) => /^https?:\/\//i.test(word)))];

// What a filter can be set to, in order
export const choicesOf = (items, pick) => [...new Set(items.flatMap(pick))].sort((a, b) => a.localeCompare(b));

// The tags borne by most, no more than `limit`
export function commonTags(items, limit = 60) {
    const counts = new Map();
    for (const tag of items.flatMap((item) => item.tags)) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, limit).map(([tag]) => tag);
}

// A LoRA got the name `to`, or is gone without it: the generation and the comparison
// follow. Changes the lists in place, as the pickers hold them
export function repoint(values, from, to) {
    for (const list of [values.loras, values.lab.picked]) {
        for (let at = list.length - 1; at >= 0; at--) {
            const name = list[at].name ?? list[at];
            if (name !== from) continue;
            if (!to) list.splice(at, 1);
            else if (list[at].name) list[at].name = to;
            else list[at] = to;
        }
    }
    if (values.lab.own[from]) {
        if (to) values.lab.own[to] = values.lab.own[from];
        delete values.lab.own[from];
    }
}
