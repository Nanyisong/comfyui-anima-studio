// What a picture file tells about how it was made: the studio's own settings,
// or what ComfyUI, A1111, NovelAI, InvokeAI, SwarmUI or Fooocus wrote into it.

// The texts of a PNG by their keys, empty for any other file
export function pngTexts(buffer) {
    const bytes = new Uint8Array(buffer);
    const view = new DataView(buffer);
    const texts = {};
    if (bytes.length < 8 || view.getUint32(0) !== 0x89504e47) return texts;
    const utf8 = new TextDecoder();
    const latin = new TextDecoder('latin1');
    for (let at = 8; at + 8 <= bytes.length;) {
        const length = view.getUint32(at);
        const type = latin.decode(bytes.subarray(at + 4, at + 8));
        const data = bytes.subarray(at + 8, at + 8 + length);
        const end = data.indexOf(0);
        if (end > 0 && type === 'tEXt') {
            texts[latin.decode(data.subarray(0, end))] = latin.decode(data.subarray(end + 1));
        } else if (end > 0 && type === 'iTXt' && data[end + 1] === 0) {
            // After the key: compression flag and method, then language and translated key
            const text = data.indexOf(0, data.indexOf(0, end + 3) + 1) + 1;
            texts[latin.decode(data.subarray(0, end))] = utf8.decode(data.subarray(text));
        }
        at += 12 + length;
    }
    return texts;
}

// The Exif block of a JPEG or WebP, null if it has none
function exifOf(bytes, view) {
    const tag = (at, length) => String.fromCharCode(...bytes.subarray(at, at + length));
    if (bytes.length > 4 && view.getUint16(0) === 0xffd8) {
        for (let at = 2; at + 4 <= bytes.length && bytes[at] === 0xff;) {
            const marker = bytes[at + 1];
            // The picture itself begins
            if (marker === 0xda) break;
            const length = view.getUint16(at + 2);
            if (marker === 0xe1 && tag(at + 4, 4) === 'Exif') return bytes.subarray(at + 10, at + 2 + length);
            at += 2 + length;
        }
    } else if (bytes.length > 12 && tag(0, 4) === 'RIFF' && tag(8, 4) === 'WEBP') {
        for (let at = 12; at + 8 <= bytes.length;) {
            const length = view.getUint32(at + 4, true);
            if (tag(at, 4) === 'EXIF') {
                const data = bytes.subarray(at + 8, at + 8 + length);
                // Some writers keep the heading of the JPEG block
                return tag(at + 8, 4) === 'Exif' ? data.subarray(6) : data;
            }
            // Chunks are padded to even sizes
            at += 8 + length + (length % 2);
        }
    }
    return null;
}

// UserComment begins with the name of its encoding
function comment(data) {
    const body = data.subarray(8);
    if (data[0] !== 0x55) return new TextDecoder().decode(body);
    // "UNICODE" is UTF-16 of either order; in Latin text the zero byte tells which
    return new TextDecoder(body[0] === 0 ? 'utf-16be' : 'utf-16le').decode(body);
}

const EXIF_IFD = 0x8769;
const USER_COMMENT = 0x9286;

// The Exif strings that can hold a prompt, as texts by the keys of a PNG
function exifTexts(exif) {
    const view = new DataView(exif.buffer, exif.byteOffset, exif.byteLength);
    const little = exif[0] === 0x49;
    const short = (at) => view.getUint16(at, little);
    const long = (at) => view.getUint32(at, little);
    const texts = {};
    function directory(start) {
        if (!start || start + 2 > exif.length) return;
        const count = short(start);
        for (let i = 0; i < count; i++) {
            const at = start + 2 + i * 12;
            if (at + 12 > exif.length) return;
            const id = short(at);
            const type = short(at + 2);
            const length = long(at + 4);
            if (id === EXIF_IFD) directory(long(at + 8));
            // Strings and raw bytes, a byte each; Pillow marks a comment as plain bytes
            if (type !== 1 && type !== 2 && type !== 7) continue;
            const from = length > 4 ? long(at + 8) : at + 8;
            const data = exif.subarray(from, from + length);
            const text = (id === USER_COMMENT ? comment(data) : new TextDecoder().decode(data)).replace(/\0+$/, '');
            // ComfyUI writes "prompt:{...}" into the tags of a WebP
            const named = text.match(/^(prompt|workflow):/);
            if (named) texts[named[1]] = text.slice(named[0].length);
            else if (id === USER_COMMENT && text.trim()) texts.parameters = text;
        }
    }
    if (exif.length > 8) directory(long(4));
    return texts;
}

// The texts of a picture of any of the usual kinds
export function pictureTexts(buffer) {
    const bytes = new Uint8Array(buffer);
    const exif = bytes.length > 12 && exifOf(bytes, new DataView(buffer));
    return exif ? exifTexts(exif) : pngTexts(buffer);
}

const parse = (text) => {
    try {
        return JSON.parse(text);
    } catch {
        return null;
    }
};

const bareName = (file) => file.split(/[\\/]/).pop().replace(/\.(safetensors|ckpt|pt)$/i, '');

// Only what has a value, so that the rest of the page stays as it is
const known = (settings) => Object.fromEntries(Object.entries(settings).filter(([, value]) => value !== undefined));

function fromGraph(graph) {
    const all = Object.entries(graph);
    const linked = (value) => (Array.isArray(value) ? graph[value[0]] : undefined);
    // The text behind a conditioning, through whatever nodes it went
    function textOf(link, input, seen = new Set()) {
        const node = linked(link);
        if (!node || seen.has(node)) return undefined;
        seen.add(node);
        const { inputs } = node;
        // Two strings joined by a node
        if (inputs.string_a !== undefined && inputs.string_b !== undefined) {
            const joined = ['string_a', 'string_b']
                .map((name) => (typeof inputs[name] === 'string' ? inputs[name] : textOf(inputs[name], input, new Set(seen))))
                .filter(Boolean);
            return joined.join(inputs.delimiter ?? ', ');
        }
        for (const name of ['text', 'text_g', 'populated_text', 'prompt', 'value', 'string']) {
            if (typeof inputs[name] === 'string') return inputs[name];
            if (Array.isArray(inputs[name])) return textOf(inputs[name], input, seen);
        }
        return textOf(inputs[input] ?? inputs.conditioning ?? inputs.source, input, seen);
    }
    const sampler = (graph.sampler?.inputs.positive ? graph.sampler : undefined)
        ?? all.map(([, node]) => node).find((node) => /KSampler/.test(node.class_type) && node.inputs.positive)
        // The detailer of the studio has no sampler node of its own
        ?? graph.detail
        // Custom sampling keeps the prompts in a guider
        ?? all.map(([, node]) => node).find((node) => /Guider/.test(node.class_type));
    if (!sampler) return null;
    const inputs = { ...sampler.inputs };
    inputs.positive ??= inputs.conditioning;
    const number = (value) => (typeof value === 'number' ? value : linked(value)?.inputs.value);
    const loaded = all.map(([, node]) => node);
    const loader = loaded.find((node) => node.inputs.unet_name) ?? loaded.find((node) => node.inputs.ckpt_name && node !== graph.finder);
    const loras = [];
    for (const [id, { inputs: lora }] of all) {
        if (id === 'turbo') continue;
        const listed = lora.loras?.__value__ ?? lora.loras;
        if (Array.isArray(listed)) {
            loras.push(...listed.filter((item) => item.active !== false && item.name));
        } else if (typeof lora.lora_name === 'string') {
            loras.push({ name: bareName(lora.lora_name), strength: lora.strength_model, clipStrength: lora.strength_clip });
        }
    }
    const turbo = graph.turbo?.inputs;
    const latent = loaded.find((node) => /Empty.*Latent/.test(node.class_type))?.inputs;
    const size = latent && typeof latent.width === 'number' && typeof latent.height === 'number';
    return known({
        prompt: textOf(inputs.positive, 'positive'),
        negative: textOf(inputs.negative, 'negative'),
        seed: number(inputs.seed ?? inputs.noise_seed),
        steps: number(inputs.steps),
        cfg: number(inputs.cfg),
        sampler: inputs.sampler_name,
        scheduler: inputs.scheduler,
        model: loader?.inputs.unet_name ?? loader?.inputs.ckpt_name,
        loras: loras.map(({ name, strength, clipStrength }) => ({
            name, strength: Number(strength), clipStrength: Number(clipStrength ?? strength), active: true,
        })),
        turbo: Boolean(turbo),
        turboLora: turbo?.lora_name,
        turboStrength: turbo?.strength_model,
        ...(size && { ratio: 'custom', width: latent.width, height: latent.height }),
    });
}

// <lora:name:0.8> means nothing outside the program that wrote it
export const withoutTags = (text) => text.replace(/<(lora|lyco|hypernet):[^>]*>/g, '').replace(/(,\s*){2,}/g, ', ').replace(/^[\s,]+|[\s,]+$/g, '');

const sized = (width, height) => (width && height ? { ratio: 'custom', width: Number(width), height: Number(height) } : {});

const numbered = (value) => (value === undefined || value === null || value === '' ? undefined : Number(value));

// Settings out of the names a program uses for them
const named = (data, { prompt, negative, seed, steps, cfg, width, height }) => (typeof data?.[prompt] === 'string' ? known({
    prompt: data[prompt],
    negative: data[negative],
    seed: numbered(data[seed]),
    steps: numbered(data[steps]),
    cfg: numbered(data[cfg]),
    ...sized(data[width], data[height]),
}) : null);

const fromNovelAI = (text, { Description }) => {
    const data = parse(text);
    return named({ prompt: Description, ...data }, {
        prompt: 'prompt', negative: 'uc', seed: 'seed', steps: 'steps', cfg: 'scale', width: 'width', height: 'height',
    });
};

const fromInvoke = (text) => named(parse(text), {
    prompt: 'positive_prompt', negative: 'negative_prompt', seed: 'seed', steps: 'steps', cfg: 'cfg_scale', width: 'width', height: 'height',
});

// SwarmUI and Fooocus put JSON where A1111 puts its lines
function fromJson(text) {
    const data = parse(text);
    if (data?.sui_image_params) {
        return named(data.sui_image_params, {
            prompt: 'prompt', negative: 'negativeprompt', seed: 'seed', steps: 'steps', cfg: 'cfgscale', width: 'width', height: 'height',
        });
    }
    return named(data, { prompt: 'prompt', negative: 'negative_prompt', seed: 'seed', steps: 'steps', cfg: 'guidance_scale' });
}

// The lines of A1111; a prompt alone, without the settings line, counts too
function fromA1111(text) {
    if (text.trimStart().startsWith('{')) return fromJson(text);
    const lines = text.trim().split('\n');
    let last = lines.findLastIndex((line) => /^Steps: /.test(line));
    if (last < 0) last = lines.length;
    const body = lines.slice(0, last).join('\n');
    const [prompt, negative = ''] = body.split(/\n?Negative prompt: /);
    const of = (name) => lines[last]?.match(new RegExp(`(?:^|, )${name}: ([^,]+)`))?.[1];
    const number = (name) => (of(name) === undefined ? undefined : Number(of(name)));
    const [width, height] = (of('Size') ?? '').split('x').map(Number);
    return known({
        prompt: withoutTags(prompt),
        negative: withoutTags(negative),
        seed: number('Seed'),
        steps: number('Steps'),
        cfg: number('CFG scale'),
        ...(width && height && { ratio: 'custom', width, height }),
    });
}

const SOURCES = [
    // The studio writes its settings as they are
    ['anima_studio', 'Anima Studio', (text) => parse(text)],
    ['prompt', 'ComfyUI', (text) => parse(text) && fromGraph(parse(text))],
    ['parameters', 'A1111', fromA1111],
    ['invokeai_metadata', 'InvokeAI', fromInvoke],
    // NovelAI uses names too common to be sure of, so it comes last
    ['Comment', 'NovelAI', fromNovelAI],
];

// { from, settings } for the texts of a picture, null if they say nothing
export function readSettings(texts) {
    for (const [key, from, read] of SOURCES) {
        const settings = texts[key] && read(texts[key], texts);
        if (settings) return { from, settings };
    }
    return null;
}
