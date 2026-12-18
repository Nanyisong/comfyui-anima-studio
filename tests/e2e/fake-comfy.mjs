// A made-up ComfyUI for the walk: the page, its files and the lists of models and nodes.
// No model is loaded and nothing is drawn; what the page queues is answered by the walk.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const WEB = fileURLToPath(new URL('../../web', import.meta.url));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.ttf': 'font/ttf' };

// node class -> input -> what it offers
const NODES = {
    UNETLoader: { unet_name: ['anima_aestheticV11.safetensors', 'waiANIMA_v10Base10.safetensors'] },
    LoraLoaderModelOnly: { lora_name: ['anima\\anima-turbo-lora-v0.2.safetensors', 'anima\\Turbo-ANIMA-v4.safetensors', 'anima\\amber.safetensors', 'anima\\basalt.safetensors'] },
    KSampler: { sampler_name: ['euler', 'euler_ancestral'], scheduler: ['simple', 'normal'] },
    AnimaLLLiteApply_sdscripts: { lllite_name: ['anima-lllite-any-test-like-v2.safetensors', 'anima-lllite-inpainting-v2.safetensors'] },
    AnimaStudioTagger: { model: ['wd-eva02-large-tagger-v3'] },
    VAELoader: { vae_name: ['qwen_image_vae.safetensors', 'other_vae.safetensors'] },
    CLIPLoader: { clip_name: ['qwen_3_06b_base.safetensors', 'qwen3vl_4b_fp8_scaled.safetensors', 'gemma4_e4b_it_fp8_scaled.safetensors'] },
    TextGenerate: { sampling_mode: ['on', 'off'] },
    AnimaStudioDetail: { sampler_name: ['euler'], regions: [''] },
    AnimaStudioRegions: { text_8: [''], close_contact: [false] },
    CheckpointLoaderSimple: { ckpt_name: ['sam3.1_multiplex_fp16.safetensors'] },
    LoadDA3Model: { model_name: ['depth_anything_3_mono_large.safetensors'] },
    UpscaleModelLoader: { model_name: ['RealESRGAN_x4plus_anime_6B.pth'] },
};

// What the studio's server tells: the language files of web/i18n
async function languages() {
    const found = [];
    for (const name of (await readdir(join(WEB, 'i18n'))).filter((each) => each.endsWith('.json')).sort()) {
        found.push({ code: name.slice(0, -5), name: JSON.parse(await readFile(join(WEB, 'i18n', name), 'utf-8'))._name });
    }
    return found;
}

const answers = {
    '/anima-studio/tags': () => [['red fox', 1000, 0], ['forest', 900, 0]],
};

async function file(response, path) {
    try {
        const body = await readFile(path);
        response.writeHead(200, { 'Content-Type': TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'no-store' });
        response.end(body);
    } catch {
        response.writeHead(404).end();
    }
}

const json = (response, value) => response.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(value));

// A message of the server to the page, as one frame: text, or bytes
function frame(data) {
    const body = Buffer.from(data);
    const long = body.length < 126 ? [body.length] : [126, body.length >> 8, body.length & 255];
    return Buffer.concat([Buffer.from([typeof data === 'string' ? 0x81 : 0x82, ...long]), body]);
}

// Resolves to the server once it listens on a free port
export function startComfy(port = 0) {
    const server = createServer(async (request, response) => {
        const { pathname } = new URL(request.url, 'http://x');
        if (pathname === '/anima-studio') return file(response, join(WEB, 'index.html'));
        if (pathname.startsWith('/anima-studio/static/')) {
            const path = normalize(join(WEB, decodeURIComponent(pathname.slice('/anima-studio/static/'.length))));
            return path.startsWith(WEB + sep) ? file(response, path) : response.writeHead(403).end();
        }
        if (pathname.startsWith('/object_info/')) {
            const name = decodeURIComponent(pathname.slice('/object_info/'.length));
            const required = Object.fromEntries(Object.entries(NODES[name] ?? {}).map(([input, values]) => [input, [values]]));
            return json(response, NODES[name] ? { [name]: { input: { required } } } : {});
        }
        if (pathname === '/anima-studio/languages') return json(response, await languages());
        if (answers[pathname]) return json(response, answers[pathname]());
        response.writeHead(404).end();
    });
    // The socket is accepted and then says only what the walk tells it to, with `say`
    const sockets = new Set();
    server.say = (data) => sockets.forEach((socket) => socket.write(frame(data)));
    server.on('upgrade', (request, socket) => {
        sockets.add(socket);
        socket.on('close', () => sockets.delete(socket));
        const accept = createHash('sha1').update(`${request.headers['sec-websocket-key']}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest('base64');
        socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
        socket.on('error', () => {});
    });
    return new Promise((done) => server.listen(port, '127.0.0.1', () => done(server)));
}
