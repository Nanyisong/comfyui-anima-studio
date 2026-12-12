import { t } from '../i18n/index.js';
// The variants of a grid: one picture for each value of one setting.

export const MAX_VARIANTS = 12;
const LORA = 'lora:';
const TITLES = { cfg: 'CFG', steps: t('common.steps'), turboStrength: t('gen.turboStrength'), seed: 'Seed' };

export const gridTitle = (param) => (param.startsWith(LORA) ? param.slice(LORA.length) : TITLES[param]);

// What can be varied with these settings, as [value, label]
export const gridParams = ({ loras, turbo }) => [
    ['cfg', TITLES.cfg],
    ['steps', TITLES.steps],
    ['seed', TITLES.seed],
    ...(turbo ? [['turboStrength', TITLES.turboStrength]] : []),
    ...loras.filter((lora) => lora.active).map(({ name }) => [`${LORA}${name}`, `LoRA ${name}`]),
];

// "0,6 0,8 1" or "3; 4.5" as numbers, null if something there is not one
export function parseValues(text) {
    const values = text.trim().split(/[;\s]+|,\s+/).filter(Boolean).map((value) => Number(value.replace(',', '.')));
    return values.every(Number.isFinite) ? values : null;
}

// What each picture of a grid differs by: [{ label, patch }], or the reason there is none
export function variants(param, text, { seed, loras }) {
    let values = parseValues(text);
    if (!values?.length) return t('grid.noValues');
    // For the seed the field says how many pictures to make
    if (param === 'seed') {
        if (values.length !== 1 || !Number.isInteger(values[0]) || values[0] < 2) return t('grid.seedCount');
        values = Array.from({ length: Math.min(values[0], MAX_VARIANTS + 1) }, (_, i) => seed + i);
    }
    if (values.length > MAX_VARIANTS) return t('grid.tooMany', { max: MAX_VARIANTS });
    return values.map((value) => ({
        label: `${gridTitle(param)}: ${value}`,
        patch: param.startsWith(LORA)
            ? {
                loras: loras.map((lora) => (lora.name === param.slice(LORA.length)
                    ? { ...lora, strength: value, clipStrength: value }
                    : lora)),
            }
            : { [param]: value },
    }));
}
