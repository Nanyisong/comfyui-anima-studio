import { server } from './browser.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cardLoras, cardName, cardWith, cleanCharacters, referenceSlot, searchCards, withLoras } from '../web/data/characters.js';
import { CharactersBlock } from '../web/blocks/characters.js';
import { CharacterCards } from '../web/blocks/character-cards.js';
import { CharactersPage } from '../web/pages/characters.js';
import { silence } from '../web/data/features.js';
import { fakeStudio } from './studio.js';

const woman = { tags: 'red hair, green eyes', loras: [{ name: 'anima/woman', strength: 0.8, clipStrength: 0.8 }], image: { file: 'anima-studio/w.png' } };

const block = (settings = {}) => {
    const studio = fakeStudio(settings);
    const added = [];
    const page = { addLoras: (loras) => added.push(...loras), markWords() {}, reference: { show() {} } };
    studio.characterCards = new CharacterCards(studio);
    studio.characterCards.cards = cleanCharacters({ Ann: woman, Bob: { tags: 'silver hair' } });
    const made = new CharactersBlock(studio, page);
    studio.lora.available = true;
    return { studio, added, made, tab: new CharactersPage(studio) };
};

test('reads cards however the file was written', () => {
    assert.deepEqual(cleanCharacters({ a: null, b: { loras: 'x', image: {} } }), { b: { tags: '', loras: [], image: null } });
    assert.deepEqual(cardLoras([{ name: 'a', active: true, strength: 1, clipStrength: 1, preview: 'p' }, { name: 'b', active: false }]),
        [{ name: 'a', strength: 1, clipStrength: 1 }]);
    assert.deepEqual(withLoras([{ name: 'a', strength: 1 }], [{ name: 'a', strength: 0.5 }, { name: 'b' }]),
        [{ name: 'a', strength: 0.5 }, { name: 'b' }]);
});

test('puts the tags into the prompt once, and the LoRAs into the generation', () => {
    const { studio, added, made } = block();
    studio.fields.prompt.value = 'safe, park,';
    made.toPrompt('Ann');
    made.toPrompt('Ann');
    assert.equal(studio.fields.prompt.value, 'safe, park, red hair, green eyes');
    assert.equal(added[0].name, 'anima/woman');
});

test('a second character goes beside the first in the reference', () => {
    const image = { file: 'b.png' };
    assert.equal(referenceSlot({ refOn: false, refImage: { file: 'a.png' } }, image), 'refImage');
    assert.equal(referenceSlot({ refOn: true, refImage: { file: 'a.png' } }, image), 'refImage2');
    assert.equal(referenceSlot({ refOn: true, refImage: image }, image), 'refImage');
    assert.equal(referenceSlot({ refOn: true, refKind: 'roleref', refImage: { file: 'a.png' } }, image), 'refImage');
});

test('saves a renamed card over the old one and keeps those of another tab', async () => {
    const { studio, tab } = block();
    let stored = { Ann: woman, Cid: { tags: 'from another tab' } };
    server({
        '/userdata/': (url, options) => {
            if (options.body) stored = JSON.parse(options.body);
            return [200, stored];
        },
    });
    tab.edit('Ann');
    document.getElementById('characterName').value = 'Anna';
    await tab.save();
    assert.deepEqual(Object.keys(stored).sort(), ['Anna', 'Cid']);
    assert.equal(tab.draft, null);
    tab.edit('Anna');
    document.getElementById('characterName').value = 'Cid';
    await tab.save();
    assert.equal(studio.said.length, 1);
    assert.deepEqual(Object.keys(stored).sort(), ['Anna', 'Cid']);
});

test('a card takes no LoRAs by itself, and keeps those it has', async () => {
    const { tab } = block({ loras: [{ name: 'anima/new', active: true, strength: 1, clipStrength: 1 }] });
    // As before ComfyUI has told of its LoRAs: there is no picker to choose with
    tab.studio.lora.available = false;
    let stored = { Ann: woman, Bob: { tags: 'silver hair' } };
    server({
        '/userdata/': (url, options) => {
            if (options.body) stored = JSON.parse(options.body);
            return [200, stored];
        },
    });
    tab.studio.characterCards.cards = cleanCharacters(stored);
    for (const name of ['Ann', 'Bob']) {
        tab.edit(name);
        document.getElementById('characterName').value = name;
        document.getElementById('characterTags').value = 'silver hair';
        await tab.save();
    }
    assert.deepEqual(stored.Ann.loras, woman.loras);
    assert.deepEqual(stored.Bob.loras, []);
});

test('switching the cards off changes no setting', () => {
    const values = { off: ['characters'] };
    silence(values);
    assert.deepEqual(Object.keys(values), ['off']);
});

test('names a card after the one its line of tags tells of', () => {
    assert.equal(cardName('1girl, tsunade \\(naruto\\), brown eyes', {}), 'tsunade (naruto)');
    assert.equal(cardName('matsumoto rangiku, bleach', { 'matsumoto rangiku': {} }), 'matsumoto rangiku 2');
    assert.equal(cardWith({ Ann: { tags: 'red hair' } }, 'red hair'), 'Ann');
    assert.equal(cardWith({}, 'red hair'), undefined);
});

test('finds cards by the words of their names and tags', () => {
    const cards = cleanCharacters({ Ann: woman, Bob: { tags: 'silver hair, tsunade \\(naruto\\)' } });
    const find = (query) => searchCards(cards, ['Ann', 'Bob'], query);
    assert.deepEqual(find(''), ['Ann', 'Bob']);
    assert.deepEqual(find('HAIR'), ['Ann', 'Bob']);
    assert.deepEqual(find('ann green'), ['Ann']);
    assert.deepEqual(find('tsunade (naruto)'), ['Bob']);
    assert.deepEqual(find('blue'), []);
});

test('keeps every card of several made at once', async () => {
    const { studio } = block();
    let stored = {};
    server({
        '/userdata/': (url, options) => {
            if (options.body) stored = JSON.parse(options.body);
            return [200, stored];
        },
    });
    const add = (name) => studio.characterCards.change((cards) => {
        cards[name] = { tags: name, loras: [], image: null };
    });
    await Promise.all([add('Ann'), add('Bob'), add('Cid')]);
    assert.deepEqual(Object.keys(stored).sort(), ['Ann', 'Bob', 'Cid']);
    assert.deepEqual(studio.characterCards.names, ['Ann', 'Bob', 'Cid']);
});

