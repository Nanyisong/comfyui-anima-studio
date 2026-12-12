// A tab of the studio. The studio calls, in this order: setup() with what ComfyUI can
// do, mount() once the form holds the settings, then the rest as things happen.

import { $ } from '../core/dom.js';

export class Page {
    // What the button under the form says here, null if the tab starts nothing
    label = null;
    // Whether the number of runs applies
    counted = false;

    constructor(studio, id, panelId) {
        this.studio = studio;
        this.id = id;
        this.panel = $(panelId);
    }

    // What the tab keeps between visits
    get values() {
        return this.studio.values;
    }

    setup() {}

    mount() {}

    // The settings have changed and are saved
    refresh() {}

    // Another tab, or this one, has come to the front
    tabChanged() {}

    // The button under the form was pressed with this tab open
    async run() {}
}
