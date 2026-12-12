import { byId, reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { RunReports } from '../web/blocks/reports.js';

beforeEach(reset);

// A studio whose pages write down what they are given
function setup() {
    const given = [];
    const note = (name) => (...rest) => given.push([name, ...rest]);
    const pages = {
        detail: { found: note('found') },
        caption: { result: note('caption') },
        lora: { result: note('lab') },
        lists: { result: note('check') },
        generate: { endless: { ended: note('ended') }, grid: { arrived: note('grid') } },
    };
    const studio = {
        values: {},
        said: [],
        status: (text) => studio.said.push(text),
        page: (id) => pages[id],
        gallery: { refresh: note('gallery') },
        stage: { result: note('shown') },
    };
    return { reports: new RunReports(studio), studio, given };
}

const picture = { filename: 'a.png', subfolder: 'x', type: 'output' };
const success = { status_str: 'success', messages: [] };

test('puts a drawn picture into the gallery and the grid', async () => {
    const { reports, studio, given } = setup();
    const run = { kind: 'k', owner: 'me', stages: null, seed: 1, grid: { id: 'g' } };
    reports.result(run, { outputs: { save: { images: [picture] } }, status: success }, 'run');
    await Promise.resolve();
    assert.deepEqual(given.map(([name]) => name), ['gallery', 'shown', 'grid', 'ended']);
    assert.deepEqual(given[0], ['gallery', 'x/a.png']);
    // The settings of the picture, without what the queue kept for itself
    assert.deepEqual(given[2][2].settings, { seed: 1, grid: { id: 'g' } });
    assert.deepEqual(studio.said, ['Готово']);
});

test('gives other results to the pages they belong to', () => {
    const { reports, given } = setup();
    reports.result({ find: 'q' }, { outputs: { spots: { spots: [[]] }, overlay: { images: [picture] } } }, 'a');
    reports.result({ lab: { cells: [] } }, { outputs: {}, status: success }, 'b');
    reports.result({ check: { line: 1 } }, { outputs: {}, status: success }, 'c');
    assert.deepEqual(given.map(([name]) => name), ['found', 'lab', 'check']);
});

test('tells what went wrong with a run', () => {
    const { reports, studio } = setup();
    const failed = { status_str: 'error', messages: [['execution_error', { exception_message: 'no memory' }]] };
    reports.result({}, { outputs: {}, status: failed }, 'a');
    reports.result({}, { outputs: {}, status: { status_str: 'error', messages: [] } }, 'b');
    reports.result({}, { outputs: { detail: { found: [0] } }, status: success }, 'c');
    assert.deepEqual(studio.said.slice(0, 2), ['Ошибка: no memory', 'Остановлено']);
    assert.match(studio.said[2], /ничего не нашёл/);
});

test('shows the progress of a run by the name of its stage', () => {
    const { reports, studio } = setup();
    reports.progress({ stages: { names: ['Генерация', 'Апскейл'] } }, 'a', 1, { value: 2, max: 8 });
    assert.deepEqual(studio.said, ['Апскейл: 2 / 8']);
    assert.deepEqual([byId('progress').max, byId('progress').value], [8, 2]);
});
