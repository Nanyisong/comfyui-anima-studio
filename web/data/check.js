// The prompts of a check of a list: one picture for each line, all with the same seed,
// to see which the model knows.

import { expander, linesOf } from './templates.js';

export const CHECK_PROMPT = 'masterpiece, best quality, score_7, safe, {line}, solo, upper body, looking at viewer, simple background';

// For lists of artists and styles: the same subject, so that only the manner differs
export const STYLE_PROMPT = 'masterpiece, best quality, score_7, safe, {line}, 1girl, adult woman, long hair, upper body, looking at viewer, city street';

export const isStyleList = (name) => name === 'artist' || name === 'style';

// {line} is where the line goes; without it the line goes last
export function checkPrompt(template, line) {
    const text = template.trim() || CHECK_PROMPT;
    return text.includes('{line}') ? text.split('{line}').join(line) : `${text.replace(/[\s,]+$/, '')}, ${line}`;
}

// What one page of a check draws: [{ line, prompt }], the templates filled in
export function checkPage(text, template, lists, { from, size, seed }) {
    return linesOf(text).slice(from, from + size)
        .map((line) => ({ line, prompt: expander(lists, seed)(checkPrompt(template, line)) }));
}
