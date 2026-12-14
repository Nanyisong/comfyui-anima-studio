// Regional prompting: each block is a rectangle with a text of its own, and the node of the
// studio draws in it what is written.

import { appendPrompt } from './prompt.js';

export const MAX_BLOCKS = 8;
// Up to here the regions were measured to hold; with more they are offered with a warning
export const SAFE_BLOCKS = 4;
const MIN_SIDE = 0.1;

const round = (value) => Math.round(value * 100) / 100;
const within = (value, low, high) => round(Math.min(Math.max(value, low), high));

export function moveRect(rect, dx, dy) {
    return { ...rect, x: within(rect.x + dx, 0, 1 - rect.w), y: within(rect.y + dy, 0, 1 - rect.h) };
}

export function resizeRect(rect, dw, dh) {
    return { ...rect, w: within(rect.w + dw, MIN_SIDE, 1 - rect.x), h: within(rect.h + dh, MIN_SIDE, 1 - rect.y) };
}

// The blocks as they can be used: a picture or an old visit may have kept anything
export const cleanBlocks = (blocks) => (Array.isArray(blocks) ? blocks : [])
    .filter((block) => block && ['x', 'y', 'w', 'h'].every((key) => Number.isFinite(block[key])))
    .slice(0, MAX_BLOCKS)
    .map(({ x, y, w, h, text }) => ({ x, y, w, h, text: String(text ?? '') }));

// A new block goes where there is most room: one of three places across the picture
export function newBlock(blocks) {
    const covered = (x) => blocks.reduce((sum, block) => sum + Math.max(0, Math.min(x + 0.3, block.x + block.w) - Math.max(x, block.x)), 0);
    const x = [0.04, 0.66, 0.35].reduce((best, each) => (covered(each) < covered(best) ? each : best));
    return { x, y: 0.08, w: 0.3, h: 0.9, text: '' };
}

// What a generation is to do with the blocks, null when none of them says anything
export function regionsOf({ regionsOn, regions, regionsPrefix = '' }) {
    const told = (regionsOn ? cleanBlocks(regions) : []).filter((block) => block.text.trim());
    return told.length ? told.map((block) => ({ ...block, text: appendPrompt(regionsPrefix, block.text) })) : null;
}
