import { test } from 'node:test';
import assert from 'node:assert/strict';
import { commonTags, folderTree, libraryView, linksOf, repoint } from '../web/data/lora-list.js';

const item = (name, more) => ({
    name, title: name, folder: '', base: 'Anima', tags: [], words: [], favorite: false, mtime: 0, size: 0, ...more,
});

test('shows of the library what the filters let through, in the chosen order', () => {
    const items = [
        item('b', { tags: ['style'], mtime: 2, size: 1 }),
        item('a', { folder: 'x', words: ['inkwash'], favorite: true, mtime: 1, size: 9 }),
        item('c', { base: 'SDXL', mtime: 3 }),
    ];
    const names = (filters) => libraryView(items, filters).map((each) => each.name);
    assert.deepEqual(names({}), ['a', 'b', 'c']);
    assert.deepEqual(names({ sort: 'new' }), ['c', 'b', 'a']);
    assert.deepEqual(names({ sort: 'size' }), ['a', 'b', 'c']);
    assert.deepEqual(names({ base: 'Anima', folder: '' }), ['b']);
    assert.deepEqual([names({ tag: 'style' }), names({ favorite: true }), names({ query: 'INKWASH' })], [['b'], ['a'], ['a']]);
});

test('a folder shows what lies inside it, and the root only its own', () => {
    const items = [item('a'), item('b', { folder: 'x' }), item('c', { folder: 'x/y' }), item('d', { folder: 'xy' })];
    const names = (folder) => libraryView(items, { folder }).map((each) => each.name);
    assert.deepEqual([names('x'), names(''), names('*').length], [['b', 'c'], ['a'], 4]);
});

test('the folders make a tree with the empty ones, and count what is inside', () => {
    const tree = folderTree(['z', 'x/empty'], [item('a'), item('c', { folder: 'x/y' }), item('b', { folder: 'x' })]);
    const flat = (node) => [[node.path, node.count], ...node.children.flatMap(flat)];
    assert.deepEqual(flat(tree), [['', 3], ['x', 2], ['x/empty', 0], ['x/y', 1], ['z', 0]]);
});

test('offers the tags borne by most first', () => {
    assert.deepEqual(commonTags([item('a', { tags: ['y', 'z'] }), item('b', { tags: ['z'] })], 1), ['z']);
});

test('keeps the choices true to a renamed and to a deleted LoRA', () => {
    const values = { loras: [{ name: 'a' }, { name: 'b' }], lab: { picked: ['a', 'b'], own: { a: { before: 'x' } } } };
    const held = values.loras;
    repoint(values, 'a', 'z');
    assert.deepEqual(values, { loras: [{ name: 'z' }, { name: 'b' }], lab: { picked: ['z', 'b'], own: { z: { before: 'x' } } } });
    repoint(values, 'z');
    assert.deepEqual(values, { loras: [{ name: 'b' }], lab: { picked: ['b'], own: {} } });
    assert.equal(values.loras, held);
});

test('takes the links out of what was pasted, each once', () => {
    const text = 'https://civitai.com/models/1\n  https://civitai.red/models/2?modelVersionId=3 look\n\nhttps://civitai.com/models/1';
    assert.deepEqual(linksOf(text), ['https://civitai.com/models/1', 'https://civitai.red/models/2?modelVersionId=3']);
    assert.deepEqual(linksOf('nothing here'), []);
});
