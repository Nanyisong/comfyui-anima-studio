// What a prompt model is told of a prompt, and how what it adds is joined to it.

// The studio filters nothing of what a model writes but this: it does not itself bring
// children and sexual matter together
const CHILD = /\b(loli|lolita|shota|child|children|childlike|kid|toddler|baby|underage|schoolgirl|schoolboy|young (girl|boy)|teen|teenage|teenager)\b/i;
const SEXUAL = /\b(nude|naked|nsfw|explicit|sex|sexual|erotic|nipples?|breasts?|cleavage|panties|underwear|lingerie|crotch|groin|pussy|penis)\b/i;
// Never added, whatever the prompt
const NEVER = /\b(loli|lolita|shota)\b/i;
// Words about the picture as a whole, which the prompt has its own
const QUALITY = /^(masterpiece|best quality|great quality|good quality|normal quality|low quality|worst quality|score_\d+|safe|sensitive|newest|recent|absurdres|highres)$/i;

const words = (tag) => tag.trim().toLowerCase().replace(/_/g, ' ');

// The plain tags of a prompt: no weights, no templates, no words of quality
export function ideaOf(prompt) {
    let text = prompt.replace(/\{[^{}]*\}/g, '');
    // Templates may stand in one another
    while (/\{[^{}]*\}/.test(text)) text = text.replace(/\{[^{}]*\}/g, '');
    return text
        .replace(/:\s*-?\d*\.?\d+\s*(?=\))/g, '')
        .replace(/(?<!\\)[()]/g, '')
        .replace(/\\([()])/g, '$1')
        .split(/[,\n]/)
        .map((tag) => tag.trim())
        .filter((tag) => tag && !QUALITY.test(tag))
        .join(', ');
}

// The rating TIPO is told of: the one the prompt names, else safe
export const ratingOf = (prompt) => ['explicit', 'nsfw', 'sensitive'].find((word) => new RegExp(`\\b${word}\\b`, 'i').test(prompt)) ?? 'safe';

// Whether this addition may follow this prompt
const fits = (prompt, added) => !NEVER.test(added)
    && !(SEXUAL.test(prompt) && CHILD.test(added))
    && !(CHILD.test(prompt) && SEXUAL.test(added));

// The tags to add: none that the prompt has, none twice
export function newTags(prompt, tags) {
    const had = new Set(ideaOf(prompt).split(',').map(words));
    const kept = [];
    // What has been added counts with the prompt, so that two additions do not meet either
    let all = prompt;
    for (const tag of tags.split(',').map((each) => each.trim().replace(/_/g, ' '))) {
        if (!tag || had.has(words(tag)) || QUALITY.test(tag) || !fits(all, tag)) continue;
        had.add(words(tag));
        all += `, ${tag}`;
        // Brackets would be read as a weight
        kept.push(tag.replace(/(?<!\\)([()])/g, '\\$1'));
    }
    return kept;
}

export function newSentences(prompt, text) {
    let all = prompt;
    return text.replace(/\s+/g, ' ').trim()
        .split(/(?<=[.!?])\s+/)
        .filter((sentence) => {
            if (!sentence || !fits(all, sentence)) return false;
            all += ` ${sentence}`;
            return true;
        })
        .join(' ');
}

// The prompt as it was written, with what was added after it
export function enlarged(prompt, { tags = '', text = '' }, what = 'both') {
    const start = prompt.trim().replace(/[,\s]+$/, '');
    const added = what === 'sentences' ? [] : newTags(prompt, tags);
    const list = [start, ...added].filter(Boolean).join(', ');
    const more = what === 'tags' ? '' : newSentences(list, text);
    if (!more) return list;
    return list ? `${list.replace(/\.$/, '')}. ${more}` : more;
}

// What a language model is told unless the user writes an instruction of their own. Qwen
// writes sentences; Gemma follows the order of tags the guides of Anima give
export const ASKS = {
    qwen: 'You write prompts for an anime image model. Expand the idea given as tags into '
        + '{count} English sentences describing the adult character, clothes, pose, background and lighting. '
        + 'Keep everything the tags say. Do not name artists, series or characters. Output only the sentences.',
    gemma: 'You write prompts for the Anima anime image model. Expand the idea given as tags into one prompt: '
        + 'first comma-separated lowercase tags with spaces instead of underscores, ordered from top to bottom: '
        + 'subject count, character appearance (hair, eyes, expression), outfit with its structure and material, '
        + 'pose with explicit hands, camera and composition, background with time, weather and objects, '
        + 'lighting and effects. End the tags with a period, then write {count} clear English sentences about the subject, pose, background and mood. '
        + 'Every character is an adult. Keep everything the tags say. Do not name artists, series or characters. '
        + 'The style is anime: never write photorealistic, realistic or camera brand words. '
        + 'Output only the prompt on one line, with no line breaks.',
};

// The instruction, with the number of sentences in place of {count}, and the tags after it
export const request = (idea, length, own = '', standard = ASKS.qwen) => `${(own.trim() || standard)
    .replaceAll('{count}', length === 'long' ? '4 or 5' : '2 or 3')}\nTags: ${idea}`;

// What a run of a language model has written, without its thoughts: tags up to the first
// sentence, if what comes before it reads as tags, and the sentences after them
export function partsOfLlm(made) {
    const text = made.replace(/<think>[\s\S]*?<\/think>/g, '').trim().replace(/\s*\n+\s*/g, ' ');
    // The model may end the tags with a period or a semicolon
    const [, head, rest] = /^(.*?[^.;\s])[.;]+\s+(?=[A-Z])(.*)$/s.exec(text) ?? [];
    const pieces = head?.split(',') ?? [];
    const size = (piece) => piece.trim().split(/\s+/).length;
    // A sentence cut at commas starts with a long piece
    // Tags may be long, but the first of them is short
    const short = pieces.length >= 3 && size(pieces[0]) <= 4;
    return short ? { tags: head, text: rest } : { tags: '', text };
}
