// The texts of prompts: their quality tags, trigger words and joining.

// Tags that tell the quality, not what is on the picture
const QUALITY = /^(masterpiece|(best|good|high|amazing) quality|score_\d+|highres|absurdres|newest|very aesthetic)$/i;

// The prompt made from a picture, behind the quality tags the old prompt began with
export function replacePrompt(prompt, text) {
    const parts = prompt.split(',').map((part) => part.trim()).filter(Boolean);
    const end = parts.findIndex((part) => !QUALITY.test(part));
    return [...parts.slice(0, end < 0 ? parts.length : end), text.trim()].join(', ');
}

// What a prompt is about: without the quality tags
export const mainText = (prompt) => (prompt ?? '').split(',')
    .map((part) => part.trim())
    .filter((part) => part && !QUALITY.test(part))
    .join(', ');

export const appendPrompt = (prompt, text) =>
    [prompt.trim().replace(/[\s,]+$/, ''), text.trim()].filter(Boolean).join(', ');

const trimWord = (word) => word.trim().replace(/[\s,]+$/, '');

// A whole tag: bounded by commas, line breaks or the ends of the prompt
function wordPattern(word) {
    const escaped = trimWord(word).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?<=^|[,\\n])[ \\t]*${escaped}[ \\t]*(?=,|\\n|$),?`, 'gi');
}

export const hasWord = (prompt, word) => wordPattern(word).test(prompt);

// Takes the word out of the prompt when it is there, appends it otherwise
export function toggleWord(prompt, word) {
    if (hasWord(prompt, word)) {
        return prompt.replace(wordPattern(word), '').replace(/^[ \t]+|[ \t,]+$/g, '');
    }
    const head = prompt.trimEnd().replace(/,$/, '');
    return head ? `${head}, ${trimWord(word)}` : trimWord(word);
}
