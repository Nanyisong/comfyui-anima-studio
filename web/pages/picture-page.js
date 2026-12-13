// A tab that works on one picture.

import { ImageInput, pastedPicture } from '../blocks/image-input.js';
import { Page } from './page.js';

export class PicturePage extends Page {
    // The setting that holds its picture
    imageKey;
    input = null;

    get image() {
        return this.values[this.imageKey];
    }

    // Called when a picture is chosen or removed
    pictureChanged(image) {
        this.values[this.imageKey] = image;
        this.studio.save();
    }

    mount() {
        this.input = new ImageInput(this.id, {
            currentResult: () => this.studio.currentResult(),
            get: () => this.image,
            set: (image) => this.pictureChanged(image),
            onError: (text) => this.studio.status(text),
        });
        // A picture copied to the clipboard goes to the tab that is open
        document.addEventListener('paste', (event) => {
            if (this.values.tab !== this.id) return;
            const file = pastedPicture(event);
            if (!file) return;
            event.preventDefault();
            this.input.use(file, 'pasted.png');
        });
    }

    // A picture of the gallery, given from its menu
    async take({ url }) {
        await this.input.takeUrl(url);
    }
}
