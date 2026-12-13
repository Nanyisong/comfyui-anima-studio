import { byId, fakeElement, reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { PictureViewer } from '../web/blocks/picture-viewer.js';
import { zoomed } from '../web/blocks/zoom.js';

beforeEach(reset);

const picture = (name) => ({ name, url: `/view?filename=${name}`, favorite: false, settings: { source: 'anima-studio/before.png' } });

function setup() {
    byId('compare').hidden = true;
    const dialog = Object.assign(byId('viewer'), { open: false });
    dialog.showModal = () => { dialog.open = true; };
    dialog.close = () => { dialog.open = false; };
    byId('compareAfter').style = {};
    byId('viewerImage').style = {};
    byId('compareStage').style = { setProperty: () => {} };
    let current = picture('a.png');
    let strip = [picture('a.png'), picture('b.png'), picture('c.png')];
    const studio = {
        fields: { controlOn: fakeElement(), refOn: fakeElement() },
        stage: { result: () => {} },
        status: () => {},
        gallery: {
            current: () => current,
            show: (entry) => { current = entry; },
            close: () => {},
            find: (name) => strip.find((entry) => entry.name === name),
            beside: (name, step) => strip[strip.findIndex((entry) => entry.name === name) + step],
            remove: async (entry) => { strip = strip.filter((each) => each !== studio.gallery.find(entry.name)); },
        },
    };
    const viewer = new PictureViewer(studio);
    const press = () => byId('pictureActions').fire('click', { target: { dataset: { action: 'compare' } } });
    const remove = () => {
        const target = { dataset: { action: 'delete' }, textContent: '' };
        byId('viewerActions').fire('click', { target });
        byId('viewerActions').fire('click', { target });
        return new Promise((done) => setImmediate(done));
    };
    return { viewer, press, remove, dialog, shown: () => !byId('compare').hidden };
}

test('lays before and after over the picture and takes it off at the second press', () => {
    const { press, shown } = setup();
    press();
    assert.equal(shown(), true);
    assert.equal(byId('compareAfter').src, '/view?filename=a.png');
    assert.match(byId('compareBefore').src, /before\.png/);
    press();
    assert.equal(shown(), false);
});

test('ends the comparison when another picture comes on screen', () => {
    const { viewer, press, shown } = setup();
    press();
    viewer.show(picture('a.png'));
    assert.equal(shown(), true);
    viewer.show(picture('b.png'));
    assert.equal(shown(), false);
});

test('walks the pictures around the opened one', () => {
    const { viewer, dialog } = setup();
    viewer.open(picture('a.png'));
    assert.equal(dialog.open, true);
    assert.equal(byId('viewerPrevious').hidden, true);
    dialog.fire('keydown', { key: 'ArrowRight' });
    assert.equal(byId('viewerImage').src, '/view?filename=b.png');
    assert.equal(byId('viewerPrevious').hidden, false);
});

test('presses the button of a key, not while it is held', () => {
    const { viewer, dialog } = setup();
    const pressed = [];
    byId('viewerActions').querySelector = (selector) => fakeElement({ click: () => pressed.push(selector) });
    viewer.open(picture('a.png'));
    dialog.fire('keydown', { key: 'а', code: 'KeyF' });
    dialog.fire('keydown', { key: 'Delete', code: 'Delete' });
    dialog.fire('keydown', { key: 'Delete', code: 'Delete', repeat: true });
    dialog.fire('keydown', { key: 'f', code: 'KeyF', ctrlKey: true });
    assert.deepEqual(pressed, ['[data-action="favorite"]', '[data-action="delete"]']);
});

test('sizes a picture between the window and four times its pixels', () => {
    assert.equal(zoomed(0.5, 0.5, 2), 1);
    assert.equal(zoomed(3, 0.5, 2), 4);
    assert.equal(zoomed(0.6, 0.5, 1 / 1.2), null);
});

test('shows the next picture after a delete and closes after the last one', async () => {
    const { viewer, dialog, remove } = setup();
    viewer.open(picture('b.png'));
    await remove();
    assert.equal(byId('viewerImage').src, '/view?filename=c.png');
    await remove();
    assert.equal(byId('viewerImage').src, '/view?filename=a.png');
    await remove();
    assert.equal(dialog.open, false);
});
