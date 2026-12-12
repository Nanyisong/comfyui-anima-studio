// Switching between the tabs: which panel is seen and what the common button does.

import { disarm } from '../core/confirm.js';
import { $ } from '../core/dom.js';
import { t } from '../i18n/index.js';

// The bar may be put away to give the picture its width
function showBar(studio) {
    const hidden = studio.values.barHidden;
    document.body.classList.toggle('bar-hidden', hidden);
    const toggle = $('barToggle');
    toggle.textContent = hidden ? '»' : '«';
    toggle.title = hidden ? t('bar.show') : t('bar.hide');
    toggle.setAttribute('aria-expanded', !hidden);
}

// Shows the pages of one section, or of none
function unfold(shown) {
    for (const section of $('tabs').querySelectorAll('section')) {
        section.classList.toggle('open', section === shown);
        section.querySelector('.section-name').setAttribute('aria-expanded', section === shown);
    }
}

// The bar of sections: a name unfolds the pages to choose from, the page stays as it is
export function mountSections(studio) {
    showBar(studio);
    $('barToggle').addEventListener('click', () => {
        studio.values.barHidden = !studio.values.barHidden;
        studio.settings.store();
        showBar(studio);
    });
    for (const section of $('tabs').querySelectorAll('section')) {
        section.querySelector('.section-name').addEventListener('click', () => {
            unfold(section.classList.contains('open') ? null : section);
        });
    }
    for (const button of $('tabs').querySelectorAll('[data-tab]')) {
        button.addEventListener('click', () => studio.showTab(button.dataset.tab));
    }
}

export function showTab(studio, id) {
    studio.values.tab = id;
    const holder = $('tabs').querySelector(`[data-tab="${id}"]`)?.closest('section');
    for (const section of $('tabs').querySelectorAll('section')) section.classList.toggle('here', section === holder);
    unfold(holder);
    studio.settings.store();
    const { current, pages } = studio;
    for (const page of pages) page.panel.hidden = page !== current;
    document.body.dataset.tab = id;
    studio.stage.work();
    studio.viewer?.closeCompare();
    // The pictures of the studio give way to the cards and results of the lab
    document.body.classList.toggle('lora-tab', id === 'lora' || id === 'library');
    const button = $('generate');
    button.disabled = false;
    button.hidden = !current.label;
    $('runsField').hidden = !current.counted;
    studio.page('generate').endless.show();
    studio.form.showRuns();
    disarm(button);
    button.textContent = current.label ?? '';
    for (const tab of $('tabs').querySelectorAll('[data-tab]')) tab.classList.toggle('chosen', tab.dataset.tab === id);
    for (const page of pages) page.tabChanged();
    studio.components.show();
}
