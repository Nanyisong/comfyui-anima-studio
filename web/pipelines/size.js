// The sizes of pictures.

export const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9'];
export const CUSTOM_RATIO = 'custom';

// Same rounding as the ResolutionSelector node
export function resolution(ratio, megapixels, multiple = 8) {
    const [w, h] = ratio.split(':').map(Number);
    const scale = Math.sqrt((megapixels * 1024 * 1024) / (w * h));
    const round = (side) => Math.round((side * scale) / multiple) * multiple;
    return [round(w), round(h)];
}

// Whether the picture takes its proportions from the control image
export const followsControl = ({ controlOn, controlImage, controlMatch }) =>
    Boolean(controlOn && controlImage && controlMatch);

export function imageSize(settings) {
    const { ratio, megapixels, width, height, controlImage } = settings;
    if (followsControl(settings)) return resolution(`${controlImage.width}:${controlImage.height}`, megapixels);
    if (ratio !== CUSTOM_RATIO) return resolution(ratio, megapixels);
    // Latent sizes go in steps of 8 pixels
    return [width, height].map((side) => Math.max(64, Math.round(side / 8) * 8));
}

// Sides of the enlarged picture, in the steps of 16 pixels the model works in
export const upscaledSize = ({ width, height }, factor) =>
    [width, height].map((side) => Math.max(16, Math.round((side * factor) / 16) * 16));
