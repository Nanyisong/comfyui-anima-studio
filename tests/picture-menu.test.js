import { byId, fakeElement, reset } from './browser.js';
import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { PictureMenu } from '../web/blocks/picture-menu.js';

beforeEach(reset);

const picture = (name) => ({ name, url: `/view?filename=${name}`, favorite: false, settings: { source: 'anima-studio/before.png' } });

function setup() {
    byId('compare').hidden = true;
    byId('pictureMenu').hidePopover = () => {};
    byId('compareAfter').style = {};
    byId('compareStage').style = { setProperty: () => {} };
    let current = picture('a.png');
    const studio = {
        fields: { controlOn: fakeElement() },
        stage: { result: () => {} },
        status: () => {},
        gallery: {
            current: () => current,
            show: (entry) => { current = entry; },
            close: () => {},
        },
    };
    const menu = new PictureMenu(studio);
    const press = () => byId('pictureActions').fire('click', { target: { dataset: { action: 'compare' } } });
    return { menu, press, shown: () => !byId('compare').hidden };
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
    const { menu, press, shown } = setup();
    press();
    menu.show(picture('a.png'));
    assert.equal(shown(), true);
    menu.show(picture('b.png'));
    assert.equal(shown(), false);
});
