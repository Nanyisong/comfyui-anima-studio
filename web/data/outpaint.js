// Extending a picture beyond its edges: how much is added on each side, and what of the
// old picture stays.

export const SIDES = ['left', 'top', 'right', 'bottom'];
export const NO_GROW = { left: 0, top: 0, right: 0, bottom: 0 };
const STEP = 16;
// How far the redrawn part reaches into the old picture, so that the seam is not seen
const OVERLAP = 0.03;

// Whole steps, and at most as much again as the picture is on that axis
export const growBy = (amount, side) => Math.min(side, Math.max(0, Math.round(amount / STEP) * STEP));

export const grown = ({ width, height }, { left, top, right, bottom }) =>
    ({ width: width + left + right, height: height + top + bottom });

// The same added on two opposite sides until the picture is of the ratio "16:9"
export function growFor({ width, height }, ratio) {
    const [across, down] = ratio.split(':').map(Number);
    if (!across || !down) return { ...NO_GROW };
    const wider = (height * across) / down - width;
    if (wider > 0) {
        const side = growBy(wider / 2, width);
        return { ...NO_GROW, left: side, right: side };
    }
    const side = growBy(((width * down) / across - height) / 2, height);
    return { ...NO_GROW, top: side, bottom: side };
}

// The part of the grown picture that is left as it is, as [x, y, width, height]
export function keptPart(image, grow) {
    const overlap = Math.round(Math.min(image.width, image.height) * OVERLAP);
    const inset = (side) => (grow[side] ? overlap : 0);
    return [
        grow.left + inset('left'),
        grow.top + inset('top'),
        image.width - inset('left') - inset('right'),
        image.height - inset('top') - inset('bottom'),
    ];
}

const paper = ({ width, height }) => Object.assign(document.createElement('canvas'), { width, height });
const asFile = (canvas) => new Promise((done) => canvas.toBlob(done));

// The grown picture, its edges drawn out into the new fields so that the model starts from
// their colours, and the mask of what is to be redrawn
export async function outpaintFiles(bitmap, grow) {
    const image = { width: bitmap.width, height: bitmap.height };
    const size = grown(image, grow);
    const picture = paper(size);
    const context = picture.getContext('2d');
    const { width, height } = image;
    // Columns and rows of the old picture: the first pixel, all of it, the last one
    const across = [[0, 1, 0, grow.left], [0, width, grow.left, width], [width - 1, 1, grow.left + width, grow.right]];
    const down = [[0, 1, 0, grow.top], [0, height, grow.top, height], [height - 1, 1, grow.top + height, grow.bottom]];
    for (const [sx, sw, x, w] of across) {
        for (const [sy, sh, y, h] of down) {
            if (w && h) context.drawImage(bitmap, sx, sy, sw, sh, x, y, w, h);
        }
    }
    const mask = paper(size);
    const white = mask.getContext('2d');
    white.fillStyle = '#fff';
    white.fillRect(0, 0, size.width, size.height);
    white.fillStyle = '#000';
    white.fillRect(...keptPart(image, grow));
    return { picture: await asFile(picture), mask: await asFile(mask) };
}
