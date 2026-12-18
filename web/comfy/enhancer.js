// The prompt enhancer of the studio's server, asked outside the queue of ComfyUI.

import { requests } from './request.js';

const { get, post } = requests('/anima-studio/enhance');

export const enhancerServer = {
    // { models: [name] }
    list: () => get(''),
    // { model, idea, length, sentences, seed, rating, quality, artist, characters, copyrights } -> { tags, text }
    write: (asked) => post('', asked),
};
