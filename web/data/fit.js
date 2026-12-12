// A picture fitted into a box keeps its shape, so bare margins are left beside it or above
// and below. Whether the point, counted from the corner of the box, is on the picture
export function onPicture({ width, height, naturalWidth, naturalHeight }, x, y) {
    const scale = Math.min(width / naturalWidth, height / naturalHeight);
    return Math.abs(x - width / 2) <= (naturalWidth * scale) / 2
        && Math.abs(y - height / 2) <= (naturalHeight * scale) / 2;
}
