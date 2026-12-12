import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { install, pickLanguage, t } from '../web/i18n/index.js';

const WEB = new URL('../web/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const DIR = join(WEB, 'i18n');
const languages = readdirSync(DIR).filter((name) => name.endsWith('.json')).map((name) => name.slice(0, -5));
const read = (code) => JSON.parse(readFileSync(join(DIR, `${code}.json`), 'utf-8'));
const dictionaries = Object.fromEntries(languages.map((code) => [code, read(code)]));

const files = (dir) => readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : [path];
});
const places = (text) => [...new Set([...(typeof text === 'string' ? [text] : Object.values(text)).join(' ').matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();

test('every language has a name and the same keys as English', () => {
    const keys = (code) => Object.keys(dictionaries[code]).sort();
    for (const code of languages) {
        assert.equal(typeof dictionaries[code]._name, 'string', code);
        assert.deepEqual(keys(code), keys('en'), `keys of ${code}`);
    }
});

test('a text keeps the places it fills in every language', () => {
    // This hint shows how a list is named in a prompt, so its braces are not places
    for (const key of Object.keys(dictionaries.en).filter((each) => each !== 'lists.hint')) {
        for (const code of languages) {
            const own = dictionaries[code][key];
            if (typeof own === 'object') assert.ok(own.other, `${code} ${key} needs "other"`);
            assert.deepEqual(places(own), places(dictionaries.en[key]), `${code} ${key}`);
        }
    }
});

test('every key the code and the markup ask for is in the dictionary', () => {
    const asked = new Set();
    for (const path of files(WEB)) {
        if (path.startsWith(DIR)) continue;
        const text = readFileSync(path, 'utf-8');
        if (path.endsWith('.js')) {
            for (const m of text.matchAll(/\bt\(\s*'([\w.]+)'/g)) asked.add(m[1]);
        } else if (path.endsWith('.html')) {
            for (const m of text.matchAll(/data-i18n(?:-\w+)?="([\w.]+)"/g)) asked.add(m[1]);
        }
    }
    assert.ok(asked.size > 100);
    for (const key of asked) assert.ok(key in dictionaries.en, `missing key ${key}`);
});

test('the page and the scripts hold no Russian outside the dictionaries', () => {
    for (const path of files(WEB)) {
        if (path.startsWith(DIR) || !/\.(js|html)$/.test(path)) continue;
        const found = readFileSync(path, 'utf-8').split('\n').find((line) => /[а-яё]/i.test(line));
        assert.equal(found, undefined, `${path}: ${found}`);
    }
});

test('a text takes its parameters and the plural form of its language', () => {
    install('en', { a: 'Hello {name}', n: { one: '{count} item', other: '{count} items' } }, {});
    assert.equal(t('a', { name: 'Ann' }), 'Hello Ann');
    assert.equal(t('n', { count: 1 }), '1 item');
    assert.equal(t('n', { count: 5 }), '5 items');
    assert.equal(t('missing.key'), 'missing.key');
    install('ru', { n: { one: '{count} штука', few: '{count} штуки', many: '{count} штук', other: '{count} штуки' } }, {});
    assert.deepEqual([1, 2, 5, 21].map((count) => t('n', { count })), ['1 штука', '2 штуки', '5 штук', '21 штука']);
});

test('a language is chosen by the setting, then by the browser', () => {
    const available = ['en', 'ru'];
    assert.equal(pickLanguage('ru', available, ['en-US']), 'ru');
    assert.equal(pickLanguage('', available, ['ru-RU', 'en']), 'ru');
    assert.equal(pickLanguage('', available, ['de-DE']), 'en');
    assert.equal(pickLanguage('xx', available, ['en']), 'en');
});

test('every refusal of the server has its text', () => {
    const asked = new Set();
    for (const folder of ['../loralib/', '../components/']) {
        const root = new URL(folder, import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
        for (const name of readdirSync(root).filter((each) => each.endsWith('.py'))) {
            for (const m of readFileSync(join(root, name), 'utf-8').matchAll(/"(server\.\w+)"/g)) asked.add(m[1]);
        }
    }
    assert.ok(asked.size > 20);
    for (const key of asked) assert.ok(key in dictionaries.en, `missing key ${key}`);
});
