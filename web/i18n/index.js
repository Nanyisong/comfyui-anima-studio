// Words of the interface in the language of the user. Each language is a file of its own
// in this folder, `<code>.json`: keys to texts, with the key `_name` telling how the
// language is called. A new language is that one file copied from `en.json` and translated.
//
// A text may hold `{name}` places filled from the parameters. One that depends on a number
// is an object of the forms the language has (`one`, `few`, `many`, `other`) and takes the
// number from the parameter `count`.

const FALLBACK = 'en';

let language = FALLBACK;
let offered = [];
let strings = {};
let fallback = {};
let plurals = new Intl.PluralRules(FALLBACK);

// Takes the texts of a language into use; `base` is what stands in for the texts it lacks
export function install(code, own, base = {}) {
    language = code;
    strings = own;
    fallback = base;
    plurals = new Intl.PluralRules(code);
    if (typeof document !== 'undefined') document.documentElement.lang = code;
}

export const currentLanguage = () => language;

// [{ code, name }] of the languages the page has
export const availableLanguages = () => offered;

function form(text, params) {
    if (typeof text !== 'object') return text;
    return text[plurals.select(Number(params.count))] ?? text.other ?? '';
}

// The text of a key. Without one in the language, the English one; without that, the key
// itself, which is also how something that is not a key yet passes through
export function t(key, params = {}) {
    const text = form(strings[key] ?? fallback[key], params);
    if (text === undefined) return key;
    return text.replace(/\{(\w+)\}/g, (place, name) => (Object.hasOwn(params, name) ? String(params[name]) : place));
}

const ATTRIBUTES = { title: 'title', placeholder: 'placeholder', label: 'aria-label', alt: 'alt' };

// Fills the markup: `data-i18n` is the text of an element, `data-i18n-title`,
// `-placeholder`, `-label` (aria-label) and `-alt` its attributes
export function translate(root = document) {
    for (const element of root.querySelectorAll('[data-i18n]')) element.textContent = t(element.dataset.i18n);
    for (const [name, attribute] of Object.entries(ATTRIBUTES)) {
        for (const element of root.querySelectorAll(`[data-i18n-${name}]`)) {
            element.setAttribute(attribute, t(element.getAttribute(`data-i18n-${name}`)));
        }
    }
}

// The language to start in: the one chosen, else the first of the browser's that exists
export function pickLanguage(chosen, available, preferred = []) {
    if (available.includes(chosen)) return chosen;
    for (const wanted of preferred) {
        const short = wanted.toLowerCase().split('-')[0];
        const found = available.find((code) => code.toLowerCase() === wanted.toLowerCase()) ?? available.find((code) => code.toLowerCase() === short);
        if (found) return found;
    }
    return available.includes(FALLBACK) ? FALLBACK : available[0];
}

// Reads the languages in the folder and puts the right one into use: [{ code, name }]
export async function setup(chosen) {
    const base = '/anima-studio/static/i18n';
    let languages = [{ code: 'en', name: 'English' }, { code: 'ru', name: 'Русский' }];
    try {
        const response = await fetch('/anima-studio/languages');
        if (response.ok) languages = await response.json();
    } catch {
        // The page is served without the server part: the two that come with it
    }
    const code = pickLanguage(chosen, languages.map((each) => each.code), navigator.languages ?? [navigator.language]);
    // Asked anew each time (ComfyUI lets a browser keep .json), or an update shows keys for texts
    const load = async (name) => (await fetch(`${base}/${name}.json`, { cache: 'no-cache' })).json();
    const [own, english] = await Promise.all([load(code), code === FALLBACK ? null : load(FALLBACK)]);
    offered = languages;
    install(code, own, english ?? own);
    document.documentElement.lang = code;
    translate();
    return { languages, code };
}
