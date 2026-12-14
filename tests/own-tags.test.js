import assert from 'node:assert/strict';
import test from 'node:test';

import './browser.js';
import { parseTags, tagsOfFile, withOwn } from '../web/blocks/own-tags.js';
import { suggest } from '../web/blocks/tags.js';

test('reads own tags from a text and from a table', () => {
    assert.deepEqual(parseTags('long_hair, ^_^\n\nganyu \\(genshin impact\\)\nlong hair'), ['long hair', '^_^', 'ganyu (genshin impact)']);
    assert.deepEqual(tagsOfFile('a.txt', '@some artist\r\nred_fox'), ['@some artist', 'red fox']);
    // As tag-autocomplete writes them: the name first, then numbers and other names
    assert.deepEqual(tagsOfFile('danbooru.csv', '1girl,0,500,"sole_female,1girls"\nhatsune_miku,4,100,\n'), ['1girl', 'hatsune miku']);
    // As a tagger writes them: the name is the column so called
    assert.deepEqual(tagsOfFile('selected_tags.CSV', '﻿tag_id,name,category,count\r\n1,blue_sky,0,9\r\n'), ['blue sky']);
});

test('offers own tags first and each tag once', () => {
    const all = withOwn(['Forest Spirit', 'forest', '@painter'], [['forest', 900, 0], ['forest path', 50, 0]]);
    assert.deepEqual(suggest(all, 'fores').map(([name]) => name), ['Forest Spirit', 'forest', 'forest path']);
    assert.deepEqual(suggest(all, '@pa').map(([name]) => name), ['@painter']);
    assert.deepEqual(suggest(all, 'forest spirit'), []);
});
