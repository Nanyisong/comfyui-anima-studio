// A studio for the tests of the pages: real settings, and runs that are only written down.

import { fakeElement } from './browser.js';
import { LoraCatalog } from '../web/lora/catalog.js';
import { Settings } from '../web/core/settings.js';
import { snapshotOf } from '../web/data/snapshot.js';
import { expandSettings } from '../web/data/templates.js';

export function fakeStudio(values = {}) {
    const settings = new Settings();
    Object.assign(settings.values, values);
    const studio = {
        settings,
        values: settings.values,
        fields: new Proxy({}, { get: (made, name) => (made[name] ??= fakeElement({ name })) }),
        lists: {},
        said: [],
        sent: [],
        status: (text) => studio.said.push(text),
        save() {},
        form: { runCount: () => settings.values.runs, wrongField: () => undefined, write() {}, showPreset() {} },
        runs: {
            series: () => () => false,
            sendUnless: async (calledOff, pipeline, snapshot) => studio.runs.send(pipeline, snapshot),
            send: async (pipeline, snapshot) => {
                studio.sent.push({ pipeline, snapshot });
                return `run-${studio.sent.length}`;
            },
        },
        lora: new LoraCatalog(),
        capabilities: { finder: 'sam3' },
        templateProblem: () => null,
        fill: (seed) => expandSettings(settings.values, studio.lists, seed),
        activeLoras: () => [],
        runValues: (from, own) => ({ ...from, ...settings.preset(), loras: [], finder: 'sam3', ...own }),
        snapshot: (seed, from) => snapshotOf(settings.values, settings.preset(), seed, from),
        randomSeed: () => 1000 + studio.sent.length,
        setSeed: (seed) => { settings.values.seed = seed; },
        // A fixed seed: each further run of a series counts on from it
        nextSeed: (fixed) => fixed,
    };
    return studio;
}
