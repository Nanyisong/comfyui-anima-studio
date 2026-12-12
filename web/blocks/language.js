// The choice of the language of the interface

import { $ } from '../core/dom.js';
import { availableLanguages, currentLanguage } from '../i18n/index.js';

export function mountLanguage(studio) {
    const select = $('language');
    select.replaceChildren(...availableLanguages().map(({ code, name }) => new Option(name, code)));
    select.value = currentLanguage();
    // Every text of the page is drawn once, so the page is read again
    select.addEventListener('change', () => {
        studio.values.language = select.value;
        studio.settings.store();
        location.reload();
    });
}
