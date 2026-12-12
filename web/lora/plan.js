// What the LoRA lab is to draw, out of what was marked and typed there.

import { appendPrompt, hasWord } from '../data/prompt.js';
import { parseValues } from '../data/variants.js';
import { t } from '../i18n/index.js';

// No more than that in one go
export const MOST = 200;

export const promptsOf = (text) => text.split('\n').map((line) => line.trim()).filter(Boolean);

const trimmed = (text) => text.replace(/[\s,]+$/, '');

const withWord = (prompt, word) => (word && !hasWord(prompt, word) ? `${trimmed(prompt)}, ${trimmed(word)}` : prompt);

export const sizeOf = (rows) => rows.reduce((sum, row) => sum + row.cells.length, 0);

// What to draw: [{ lora, cells: [{ prompt, number, weight, loras }] }], or the reason
// it cannot be. The row without a LoRA has `lora` null
export function labPlan({ loras, prompt, prompts, weights, words, baseline, own }) {
    const texts = promptsOf(prompts);
    if (!texts.length) texts.push(prompt);
    const everywhere = parseValues(weights);
    if (!everywhere) return t('plan.weights');
    const rows = [];
    for (const lora of loras) {
        const mine = parseValues(own[lora.name]?.weights ?? '');
        if (!mine) return t('plan.loraWeights', { name: lora.name });
        const list = mine.length ? mine : everywhere.length ? everywhere : [lora.strength];
        const word = words ? own[lora.name]?.word ?? lora.words[0] ?? '' : '';
        // Words of its own go before the prompt, as the pre-prompt of the detailer does
        const before = own[lora.name]?.before?.trim();
        rows.push({
            lora,
            cells: texts.map((text) => (before ? appendPrompt(before, text) : text)).flatMap((text, index) => list.map((weight) => ({
                prompt: withWord(text, word),
                number: index + 1,
                weight,
                loras: [{ ...lora, strength: weight, clipStrength: weight, active: true }],
            }))),
        });
    }
    if (baseline && rows.length) {
        rows.unshift({ lora: null, cells: texts.map((text, index) => ({ prompt: text, number: index + 1, loras: [] })) });
    }
    if (sizeOf(rows) > MOST) return t('plan.tooMany', { count: sizeOf(rows), max: MOST });
    return rows;
}
