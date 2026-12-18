import './browser.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { ASKS, enlarged, ideaOf, newSentences, newTags, partsOfLlm, ratingOf, request } from '../web/data/enhance.js';
import { EnhancePipeline } from '../web/pipelines/enhance.js';

const PROMPT = 'masterpiece, best quality, score_7, safe, 1girl, (long hair:1.2), saber \\(fate\\), {sun|{rain|snow}}';

test('a model is told the plain tags: no quality words, weights or templates', () => {
    assert.equal(ideaOf(PROMPT), '1girl, long hair, saber (fate)');
});

test('the prompt stays as written and the new tags and sentences follow it', () => {
    const whole = enlarged(`${PROMPT}, `, { tags: 'long_hair, smile, smile, masterpiece, red (flower)', text: 'She smiles. A garden.' });
    assert.equal(whole, `${PROMPT}, smile, red \\(flower\\). She smiles. A garden.`);
    assert.equal(enlarged('fox', { tags: 'forest', text: 'A fox.' }, 'tags'), 'fox, forest');
    assert.equal(enlarged('fox', { tags: 'forest', text: 'A fox.' }, 'sentences'), 'fox. A fox.');
});

test('what a model writes is kept, sexual words and names of artists too', () => {
    assert.deepEqual(newTags('1girl', 'cleavage, breasts, grass'), ['cleavage', 'breasts', 'grass']);
    assert.equal(newSentences('1girl', 'Drawn by the artist someone. She wears a bikini.'), 'Drawn by the artist someone. She wears a bikini.');
    assert.deepEqual(newTags('a park', 'child, kite'), ['child', 'kite']);
    assert.equal(ratingOf('1girl, nsfw'), 'nsfw');
    assert.equal(ratingOf('1girl'), 'safe');
});

test('children and sexual matter are not brought together', () => {
    assert.deepEqual(newTags('nude, bed', 'child, pillow'), ['pillow']);
    assert.deepEqual(newTags('a child, park', 'underwear, kite'), ['kite']);
    assert.deepEqual(newTags('a park', 'child, nude, loli'), ['child']);
    assert.equal(newSentences('nsfw, 1girl', 'A teenager stands. A lamp glows.'), 'A lamp glows.');
});

test('splits what a language model wrote into tags and sentences, if it wrote tags', () => {
    assert.deepEqual(partsOfLlm('<think>hm</think> A fox.'), { tags: '', text: 'A fox.' });
    assert.deepEqual(partsOfLlm('A tall witch stands in the library, her hair long, her robe black. The air is quiet.'),
        { tags: '', text: 'A tall witch stands in the library, her hair long, her robe black. The air is quiet.' });
    assert.deepEqual(partsOfLlm('1girl, long dark hair, amber eyes, black velvet robe, medium shot, moody. A witch leans on a shelf. It is quiet.\n'),
        { tags: '1girl, long dark hair, amber eyes, black velvet robe, medium shot, moody', text: 'A witch leans on a shelf. It is quiet.' });
    // As Gemma wrote them: long tags, and a double period or a semicolon before the sentences
    assert.deepEqual(partsOfLlm('1girl, mature female, long flowing dark hair, standing gracefully with one hand resting on a stack of ancient tomes and the other slightly outstretched, medium shot. A mysterious woman stands in a library. The mood is quiet.'),
        { tags: '1girl, mature female, long flowing dark hair, standing gracefully with one hand resting on a stack of ancient tomes and the other slightly outstretched, medium shot', text: 'A mysterious woman stands in a library. The mood is quiet.' });
    assert.deepEqual(partsOfLlm('long dark hair, green eyes, one hand on a tome, soft ethereal glow from floating magical runes.. A woman stands. It is quiet.'),
        { tags: 'long dark hair, green eyes, one hand on a tome, soft ethereal glow from floating magical runes', text: 'A woman stands. It is quiet.' });
    // A semicolon between the tags and the sentences
    assert.deepEqual(partsOfLlm('1girl, witch, long dark hair, green eyes, dramatic shadows, anime; A woman stands in a library. It is quiet.'),
        { tags: '1girl, witch, long dark hair, green eyes, dramatic shadows, anime', text: 'A woman stands in a library. It is quiet.' });
    assert.equal(enlarged('1girl, witch', partsOfLlm('1girl, witch, long hair, hat. A witch.'), 'both'), '1girl, witch, long hair, hat. A witch.');
});

test('queues Qwen with a run that ends in the text the page reads', () => {
    const graph = new EnhancePipeline({ model: 'm', idea: 'fox', length: 'short', seeds: [3] }).graph;
    assert.deepEqual(Object.keys(graph), ['reader', 'words', 'enhanced']);
    assert.match(graph.words.inputs.prompt, /Tags: fox$/);
    assert.deepEqual(graph.enhanced.inputs.source, ['words', 0]);
});

test('Qwen is told the instruction of the user, or the standard one, and the tags', () => {
    assert.equal(request('fox', 'short', ' Write {count} lines. '), 'Write 2 or 3 lines.\nTags: fox');
    assert.equal(request('fox', 'long', '  '), `${ASKS.qwen.replace('{count}', '4 or 5')}\nTags: fox`);
});

test('several variants are written by the model loaded once', () => {
    const { graph } = new EnhancePipeline({ model: 'm', idea: 'fox', length: 'short', seeds: [3, 4] });
    assert.deepEqual(Object.keys(graph), ['reader', 'words', 'enhanced', 'words2', 'enhanced2']);
    assert.equal(graph.words2.inputs['sampling_mode.seed'], 4);
    assert.deepEqual(graph.enhanced2.inputs.source, ['words2', 0]);
});

test('Gemma is loaded as a text encoder of its own kind and told its own instruction', () => {
    const { graph } = new EnhancePipeline({ model: 'g', type: 'stable_diffusion', idea: 'fox', length: 'long', seeds: [1], standard: ASKS.gemma });
    assert.equal(graph.reader.inputs.type, 'stable_diffusion');
    assert.match(graph.words.inputs.prompt, /^You write prompts for the Anima anime image model[\s\S]*4 or 5 clear English sentences[\s\S]*\nTags: fox$/);
});
