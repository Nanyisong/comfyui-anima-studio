// Named sets of generation settings, kept as a file of the ComfyUI user, so that
// they do not go with the browser's data.

import { userFile } from '../comfy/userdata.js';
import { confirmed, disarm } from '../core/confirm.js';
import { t } from '../i18n/index.js';

const file = userFile('anima-studio-presets.json');

// What a preset holds: how a picture is made, not which one (no seed, no sample)
export const PRESET_FIELDS = ['prompt', 'negative', 'loras', 'lorasOn', 'model', 'turbo', 'turboLora', 'steps', 'cfg',
    'turboStrength', 'sampler', 'scheduler', 'ratio', 'megapixels', 'width', 'height', 'detailStyle'];

export const presetOf = (values) => structuredClone(Object.fromEntries(PRESET_FIELDS.map((name) => [name, values[name]])));

const load = async () => (await file.read()) ?? {};

async function store(presets) {
    const response = await file.write(JSON.stringify(presets));
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
}

export function initPresets({ select, save, remove, row, naming, nameField, confirmName, cancelName, current, apply, onError }) {
    let presets = {};

    function render(chosen = '') {
        const names = Object.keys(presets).sort((a, b) => a.localeCompare(b));
        select.replaceChildren(new Option(t('preset.none'), ''), ...names.map((name) => new Option(name, name)));
        select.value = chosen;
        remove.disabled = !chosen;
    }

    // Read again before a change: another tab may have saved its own
    async function change(edit, chosen) {
        try {
            presets = await load();
            edit(presets);
            await store(presets);
            render(chosen);
        } catch (error) {
            onError(t('preset.saveFailed', { error: error.message }));
        }
    }

    select.addEventListener('change', () => {
        disarm(remove);
        remove.disabled = !select.value;
        if (select.value) apply(structuredClone(presets[select.value]));
    });
    // The name is typed in place of the row of buttons
    function askName(on) {
        row.hidden = on;
        naming.hidden = !on;
    }
    // The button tells whether a preset is about to be replaced
    function check() {
        const name = nameField.value.trim();
        confirmName.disabled = !name;
        confirmName.textContent = Object.hasOwn(presets, name) ? t('preset.replace') : t('common.save');
    }
    function keep() {
        const name = nameField.value.trim();
        if (!name) return;
        askName(false);
        change((all) => { all[name] = presetOf(current()); }, name);
    }

    save.addEventListener('click', () => {
        askName(true);
        nameField.value = select.value;
        check();
        nameField.select();
    });
    nameField.addEventListener('input', check);
    nameField.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== 'Escape') return;
        // Enter would start a generation: the field stands in the same form
        event.preventDefault();
        event.stopPropagation();
        if (event.key === 'Enter') keep();
        else askName(false);
    });
    confirmName.addEventListener('click', keep);
    cancelName.addEventListener('click', () => askName(false));
    remove.addEventListener('click', () => {
        const name = select.value;
        if (name && confirmed(remove, t('common.confirmDelete'))) change((all) => delete all[name], '');
    });
    load().then((found) => {
        presets = found;
        render();
    }, (error) => onError(t('preset.readFailed', { error: error.message })));
}
