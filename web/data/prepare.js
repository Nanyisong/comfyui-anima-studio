// What the ControlNet gets instead of the colour picture: its greys, its lines or its depth.
// It is done here, in the size of the picture to be made, so that the preview is
// exactly the image the model sees.

export const grayscale = (rgba) =>
    Float32Array.from({ length: rgba.length / 4 }, (_, i) =>
        (0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]) / 255);

function blur(source, width, height) {
    const weights = [1, 4, 6, 4, 1].map((value) => value / 16);
    const pass = (input, stepX, stepY) => {
        const output = new Float32Array(input.length);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                let sum = 0;
                for (let k = -2; k <= 2; k++) {
                    const column = Math.min(width - 1, Math.max(0, x + k * stepX));
                    const row = Math.min(height - 1, Math.max(0, y + k * stepY));
                    sum += input[row * width + column] * weights[k + 2];
                }
                output[y * width + x] = sum;
            }
        }
        return output;
    };
    return pass(pass(source, 1, 0), 0, 1);
}

// Canny edges of greys 0..1: 1 where a line runs. A line starts at a strength of `high`
// and is followed as long as it stays above `low`.
export function canny(gray, width, height, low, high) {
    const smooth = blur(gray, width, height);
    const strength = new Float32Array(width * height);
    // Which pair of neighbours lies across the line
    const across = new Int32Array(width * height);
    for (let y = 1; y < height - 1; y++) {
        for (let x = 1; x < width - 1; x++) {
            const i = y * width + x;
            const [a, b, c] = [smooth[i - width - 1], smooth[i - width], smooth[i - width + 1]];
            const [d, f] = [smooth[i - 1], smooth[i + 1]];
            const [g, h, j] = [smooth[i + width - 1], smooth[i + width], smooth[i + width + 1]];
            const gx = c + 2 * f + j - a - 2 * d - g;
            const gy = g + 2 * h + j - a - 2 * b - c;
            strength[i] = Math.hypot(gx, gy) / 4;
            const slope = Math.abs(gy) / (Math.abs(gx) || 1e-9);
            across[i] = slope < 0.414 ? 1 : slope > 2.414 ? width : gx * gy > 0 ? width + 1 : width - 1;
        }
    }
    // Only the crest of a slope stays, so that lines are thin
    const crest = (i) => across[i] !== 0
        && strength[i] >= strength[i - across[i]] && strength[i] > strength[i + across[i]];
    const edges = new Uint8Array(width * height);
    const stack = [];
    for (let i = 0; i < strength.length; i++) {
        if (strength[i] >= high && crest(i)) {
            edges[i] = 1;
            stack.push(i);
        }
    }
    while (stack.length) {
        const i = stack.pop();
        for (const step of [-width - 1, -width, -width + 1, -1, 1, width - 1, width, width + 1]) {
            const next = i + step;
            if (!edges[next] && strength[next] >= low && crest(next)) {
                edges[next] = 1;
                stack.push(next);
            }
        }
    }
    return edges;
}

// Three passes of a box average, close to a gaussian blur of the given radius
function soften(values, width, height, radius) {
    let source = values;
    for (let pass = 0; pass < 6; pass++) {
        const across = pass % 2 === 0;
        const [lines, length, step, next] = across ? [height, width, 1, width] : [width, height, width, 1];
        const output = new Float32Array(source.length);
        for (let line = 0; line < lines; line++) {
            const at = (i) => source[line * next + Math.min(length - 1, Math.max(0, i)) * step];
            let sum = 0;
            for (let i = -radius; i <= radius; i++) sum += at(i);
            for (let i = 0; i < length; i++) {
                output[line * next + i * step] = sum / (2 * radius + 1);
                sum += at(i + radius + 1) - at(i - radius);
            }
        }
        source = output;
    }
    return source;
}

// A depth map 0..1 made less binding: whatever is farther than `cut` turns black, which
// leaves the background to the prompt, and a blur loosens the outlines
export function shapeDepth(values, width, height, cut, blur) {
    const near = values.map((value) => (value < cut ? 0 : value));
    return blur > 0 ? soften(near, width, height, Math.round(blur)) : near;
}

const paint = (image, values) => {
    for (let i = 0; i < values.length; i++) {
        image.data.fill(Math.round(values[i] * 255), i * 4, i * 4 + 3);
    }
};

// A copy of a depth map with the settings of the block applied
export function shapedMap(map, cut, blur) {
    if (!cut && !blur) return map;
    const canvas = Object.assign(document.createElement('canvas'), { width: map.width, height: map.height });
    const context = canvas.getContext('2d');
    const image = map.getContext('2d').getImageData(0, 0, map.width, map.height);
    paint(image, shapeDepth(grayscale(image.data), map.width, map.height, cut, blur));
    context.putImageData(image, 0, 0);
    return canvas;
}

// The picture cut and scaled to the size of the generation, then turned into greys, lines or depth
export async function prepare(blob, method, [width, height], low, high, depthOf) {
    const picture = await createImageBitmap(blob);
    const canvas = Object.assign(document.createElement('canvas'), { width, height });
    const context = canvas.getContext('2d', { willReadFrequently: true });
    // Transparent places of a sketch are paper, not black
    context.fillStyle = '#fff';
    context.fillRect(0, 0, width, height);
    const scale = Math.max(width / picture.width, height / picture.height);
    const [w, h] = [picture.width * scale, picture.height * scale];
    context.drawImage(picture, (width - w) / 2, (height - h) / 2, w, h);

    if (method === 'depth') {
        context.drawImage(await depthOf(canvas), 0, 0, width, height);
        return canvas;
    }
    const image = context.getImageData(0, 0, width, height);
    let values = grayscale(image.data);
    if (method !== 'gray') {
        const edges = canny(values, width, height, low, high);
        values = method === 'lines' ? edges : edges.map((edge) => 1 - edge);
    }
    paint(image, values);
    context.putImageData(image, 0, 0);
    return canvas;
}
