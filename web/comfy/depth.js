// Depth maps, which ComfyUI draws and which are kept beside the control images.

import { DepthPipeline } from '../pipelines/caption.js';
import { fetchFile, imageUrl, upload, UPLOAD_FOLDER, viewUrl } from './api.js';
import { t } from '../i18n/index.js';

// The tail of the name tells how the map was made
export const depthFileName = (source, width, height, { resolution, normalization }) =>
    `depthmap-${source.replace(/\.[^.]+$/, '')}-${width}x${height}-${normalization}-${resolution}.png`;

const toBlob = (canvas) => new Promise((done) => canvas.toBlob(done));

// The depth map of a canvas: the kept one, so a reload finds it, or a new one, which
// waits its turn in the queue
export async function depthMap(api, canvas, { model, resolution, normalization }, name) {
    const kept = await fetchFile(viewUrl(`${UPLOAD_FOLDER}/${name}`));
    if (kept) return createImageBitmap(kept);
    const { file } = await upload(await toBlob(canvas), `depth-source-${canvas.width}x${canvas.height}.png`);
    const queued = await api.post('/prompt', { prompt: new DepthPipeline({ image: file, model, resolution, normalization }).graph });
    if (!queued.ok) throw new Error(t('depth.refused'));
    const { prompt_id: id } = await queued.json();
    // Ten minutes at most: a job taken out of the queue never reaches the history
    for (let tries = 0; ; tries++) {
        if (tries > 850) throw new Error(t('depth.never'));
        await new Promise((done) => setTimeout(done, 700));
        const run = await api.history(id);
        if (!run) continue;
        const image = run.outputs.show?.images[0];
        if (!image) throw new Error(t('depth.none'));
        const made = await fetchFile(imageUrl(image));
        await upload(made, name);
        return createImageBitmap(made);
    }
}
