export type CtaImages = { top: HTMLImageElement; bottom: HTMLImageElement };

export const FRAMES: number;
/** The frame each 5-minute scene is held on. */
export const HOLDS: number[];
/** How long each frame shows, in hundredths of a second. */
export const DELAYS: number[];
export const WIDTH: number;
export const HEIGHT: number;
/** The part of the 1920x1080 frame that has anything in it. */
export const AREA: { x: number; y: number; w: number; h: number };

/** Draws one frame into a canvas the size of AREA and returns its pixels. */
export function drawFrame(context: CanvasRenderingContext2D, frame: number, images: CtaImages): ImageData;

export function exportGif(images: CtaImages, onProgress: (share: number) => void): Promise<Blob>;
