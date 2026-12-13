// The folders of the LoRAs as a tree: one is chosen, and a LoRA dropped on one moves there.

import { button, element } from '../core/dom.js';
import { t } from '../i18n/index.js';

// What a card being dragged carries: the file of its LoRA
export const DRAGGED = 'application/x-anima-lora';

// `tree` of data/lora-list.js; `chosen` is a path, '*' for every folder, '' for the root.
// `closed` is the list of the folded ones, changed in place
export function drawFolders(holder, tree, { chosen, closed, onChoose, onDrop, onFold }) {
    const name = (label, path, count, takes) => {
        const made = button('', () => onChoose(path));
        made.className = 'folder-name';
        made.setAttribute('aria-pressed', path === chosen);
        made.append(element('span', { textContent: label }), element('small', { textContent: count }));
        if (takes) {
            made.addEventListener('dragover', (event) => {
                if (!event.dataTransfer.types.includes(DRAGGED)) return;
                event.preventDefault();
                made.classList.add('over');
            });
            made.addEventListener('dragleave', () => made.classList.remove('over'));
            made.addEventListener('drop', (event) => {
                event.preventDefault();
                made.classList.remove('over');
                const file = event.dataTransfer.getData(DRAGGED);
                if (file) onDrop(file, path);
            });
        }
        return made;
    };

    const branch = (node) => {
        const open = !closed.includes(node.path);
        const row = element('div', { className: 'folder-row' });
        const item = element('li');
        if (node.children.length) {
            const fold = button(open ? '▾' : '▸', () => {
                if (open) closed.push(node.path);
                else closed.splice(closed.indexOf(node.path), 1);
                onFold();
            });
            fold.className = 'folder-fold';
            fold.title = node.name;
            fold.setAttribute('aria-expanded', open);
            row.append(fold);
        }
        row.append(name(node.name, node.path, node.count, true));
        item.append(row);
        if (node.children.length && open) {
            const inside = element('ul');
            inside.append(...node.children.map(branch));
            item.append(inside);
        }
        return item;
    };

    const list = element('ul');
    const top = (label, path, count, takes) => {
        const item = element('li');
        const row = element('div', { className: 'folder-row' });
        row.append(name(label, path, count, takes));
        item.append(row);
        return item;
    };
    const own = tree.count - tree.children.reduce((sum, node) => sum + node.count, 0);
    list.append(top(t('library.allFolders'), '*', tree.count, false), top(t('library.rootFolder'), '', own, true), ...tree.children.map(branch));
    holder.replaceChildren(list);
}
