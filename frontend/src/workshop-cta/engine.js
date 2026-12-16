// Workshop CTA overlay for StreamYard: the box and the name bar come pre-rendered in base_top.webp /
// base_bottom.webp (one tile per frame). Two scenes, 5 minutes each: frame 40 holds scene 1, the card folds and reopens,
// frame 70 holds scene 2. exportGif() writes delta frames over a fixed palette, and the loop is exactly 10 minutes.
import { META, PALETTE } from "./base.js";

export const FRAMES = META.frames;
/** The frame each scene is held on. */
export const HOLDS = META.holds;
export const WIDTH = 1920;
export const HEIGHT = 1080;
/** Covers the box and the name bar; the rest of the frame is always transparent. */
export const AREA = { x: 1160, y: 20, w: 760, h: 980 };

const TRANSPARENT = 255;

/** How long each frame shows, in hundredths of a second. The change between the scenes runs faster, and each hold
 *  fills its scene up to 5 minutes: scene 1 from the first frame, scene 2 from the start of the change. */
export const DELAYS = Array.from({ length: FRAMES }, (_, i) => (i > HOLDS[0] && i < HOLDS[1] ? META.change_cs : META.delay_cs));
HOLDS.forEach((hold, n) => {
  const scene = n ? DELAYS.slice(HOLDS[n - 1] + 1) : DELAYS.slice(0, hold + 1);
  DELAYS[hold] += META.scene_s * 100 - scene.reduce((a, b) => a + b, 0);
});

/** Draws one overlay frame into a canvas the size of AREA, with GIF-style on/off transparency. */
export function drawFrame(context, frame, images) {
  const { top, bottom, cols } = META;
  context.clearRect(0, 0, AREA.w, AREA.h);
  context.drawImage(images.top, (frame % cols) * top.w, Math.floor(frame / cols) * top.h, top.w, top.h, top.x - AREA.x, top.y - AREA.y, top.w, top.h);
  context.drawImage(
    images.bottom,
    (frame % cols) * bottom.w,
    Math.floor(frame / cols) * bottom.h,
    bottom.w,
    bottom.h,
    bottom.x - AREA.x,
    bottom.y - AREA.y,
    bottom.w,
    bottom.h,
  );
  const image = context.getImageData(0, 0, AREA.w, AREA.h);
  const data = image.data;
  for (let p = 3; p < data.length; p += 4) data[p] = data[p] >= 128 ? 255 : 0;
  context.putImageData(image, 0, 0);
  return image;
}

/** GIF LZW for 8-bit indices: the min-code-size byte, then the data in sub-blocks. */
function lzw(pixels) {
  const out = [];
  let cur = 0;
  let shift = 0;
  let codeSize = 9;
  let next = 258;
  const size = 1 << 20;
  const keys = new Int32Array(size);
  const values = new Int16Array(size);
  const generations = new Uint32Array(size);
  let generation = 1;
  const emit = (code) => {
    cur |= code << shift;
    shift += codeSize;
    while (shift >= 8) {
      out.push(cur & 255);
      cur >>>= 8;
      shift -= 8;
    }
  };
  emit(256);
  let prefix = pixels[0];
  for (let i = 1; i < pixels.length; i++) {
    const k = pixels[i];
    const key = (prefix << 8) | k;
    let h = ((key * 2654435761) >>> 12) & (size - 1);
    while (generations[h] === generation && keys[h] !== key) h = (h + 1) & (size - 1);
    if (generations[h] === generation) {
      prefix = values[h];
      continue;
    }
    emit(prefix);
    if (next === 4096) {
      emit(256);
      next = 258;
      codeSize = 9;
      generation++;
    } else {
      if (next >= 1 << codeSize) codeSize++;
      generations[h] = generation;
      keys[h] = key;
      values[h] = next++;
    }
    prefix = k;
  }
  emit(prefix);
  emit(257);
  if (shift > 0) out.push(cur & 255);
  const blocks = [8];
  for (let i = 0; i < out.length; i += 255) {
    const n = Math.min(255, out.length - i);
    blocks.push(n);
    for (let j = 0; j < n; j++) blocks.push(out[i + j]);
  }
  blocks.push(0);
  return blocks;
}

/** Builds the 10-minute GIF. */
export async function exportGif(images, onProgress) {
  const W = AREA.w;
  const H = AREA.h;
  const T = TRANSPARENT;
  const THRESHOLD = 18; // colour changes this small keep what is already on screen
  const TOLERANCE = 3000; // stray dither pixels the name bar may leave behind
  const TOP_ROWS = 400 - AREA.y; // the redrawn box is always exact
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const context = canvas.getContext("2d", { willReadFrequently: true });

  const R = new Int16Array(256);
  const G = new Int16Array(256);
  const B = new Int16Array(256);
  PALETTE.forEach((c, i) => {
    R[i] = c[0];
    G[i] = c[1];
    B[i] = c[2];
  });
  const cache = new Map();
  const nearest = (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let v = cache.get(key);
    if (v !== undefined) return v;
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < PALETTE.length; i++) {
      const dr = r - R[i];
      const dg = g - G[i];
      const db = b - B[i];
      const distance = dr * dr + dg * dg + db * db;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = i;
      }
    }
    cache.set(key, best);
    return best;
  };
  const indexed = (frame) => {
    const data = drawFrame(context, frame, images).data;
    const q = new Uint8Array(W * H);
    for (let p = 0, j = 0; p < q.length; p++, j += 4) q[p] = data[j + 3] ? nearest(data[j], data[j + 1], data[j + 2]) : T;
    return q;
  };

  const bytes = [];
  const push = (...values) => {
    for (const v of values) bytes.push(v);
  };
  const u16 = (v) => push(v & 255, (v >> 8) & 255);
  const ascii = (s) => [...s].map((c) => c.charCodeAt(0));
  push(...ascii("GIF89a"));
  u16(WIDTH);
  u16(HEIGHT);
  push(0xf7, T, 0);
  for (let i = 0; i < 256; i++) push(...(PALETTE[i] ?? PALETTE[0]));
  push(0x21, 0xff, 0x0b, ...ascii("NETSCAPE2.0"), 0x03, 0x01, 0x00, 0x00, 0x00);
  let screen = new Uint8Array(W * H).fill(T);
  let current = indexed(0);
  const counts = new Int32Array(256);
  for (let i = 0; i < FRAMES; i++) {
    const target = current;
    const following = i + 1 < FRAMES ? indexed(i + 1) : null;
    for (let p = 0; p < target.length; p++) {
      const a = target[p];
      const c = screen[p];
      if (a !== c && a !== T && c !== T && Math.abs(R[a] - R[c]) + Math.abs(G[a] - G[c]) + Math.abs(B[a] - B[c]) <= THRESHOLD) target[p] = c;
    }
    let x0 = W, y0 = H, x1 = -1, y1 = -1;
    const grow = (x, y) => {
      if (x < x0) x0 = x;
      if (y < y0) y0 = y;
      if (x + 1 > x1) x1 = x + 1;
      if (y + 1 > y1) y1 = y + 1;
    };
    for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (target[p] !== screen[p]) grow(x, y);
    if (x1 < 0) [x0, y0, x1, y1] = [0, 0, 1, 1];
    let disposal = 1;
    if (following) {
      // Pixels that turn transparent next need this frame cleared afterwards (disposal 2).
      let cx0 = W, cy0 = H, cx1 = -1, cy1 = -1;
      const clearBox = (x, y) => {
        if (x < cx0) cx0 = x;
        if (y < cy0) cy0 = y;
        if (x + 1 > cx1) cx1 = x + 1;
        if (y + 1 > cy1) cy1 = y + 1;
      };
      const strays = [];
      for (let y = 0, p = 0; y < H; y++)
        for (let x = 0; x < W; x++, p++)
          if (following[p] === T && target[p] !== T) {
            if (y < TOP_ROWS) clearBox(x, y);
            else strays.push(p);
          }
      if (strays.length <= (HOLDS.includes(i + 1) ? 0 : TOLERANCE)) {
        for (const p of strays) {
          // Keep a stray name-bar pixel, coloured like its neighbours.
          const y = (p / W) | 0;
          const x = p - y * W;
          const seen = [];
          for (let yy = Math.max(y - 3, 0); yy < Math.min(y + 4, H); yy++)
            for (let xx = Math.max(x - 3, 0); xx < Math.min(x + 4, W); xx++) {
              const v = following[yy * W + xx];
              if (v !== T) {
                if (!counts[v]) seen.push(v);
                counts[v]++;
              }
            }
          let best = -1;
          let bestCount = 0;
          for (const v of seen) {
            if (counts[v] > bestCount || (counts[v] === bestCount && v < best)) {
              bestCount = counts[v];
              best = v;
            }
            counts[v] = 0;
          }
          following[p] = best >= 0 ? best : target[p];
        }
      } else {
        for (const p of strays) clearBox(p % W, (p / W) | 0);
      }
      if (cx1 >= 0) {
        x0 = Math.min(x0, cx0);
        y0 = Math.min(y0, cy0);
        x1 = Math.max(x1, cx1);
        y1 = Math.max(y1, cy1);
        disposal = 2;
      }
    } else {
      for (let y = 0, p = 0; y < H; y++) for (let x = 0; x < W; x++, p++) if (target[p] !== T) grow(x, y);
      disposal = 2;
    }
    const w = x1 - x0;
    const h = y1 - y0;
    const sub = new Uint8Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const p = (y + y0) * W + x + x0;
        sub[y * w + x] = target[p] === screen[p] ? T : target[p];
      }
    push(0x21, 0xf9, 0x04, (disposal << 2) | 1);
    u16(DELAYS[i]);
    push(T, 0, 0x2c);
    u16(x0 + AREA.x);
    u16(y0 + AREA.y);
    u16(w);
    u16(h);
    push(0);
    const data = lzw(sub);
    for (let k = 0; k < data.length; k++) bytes.push(data[k]);
    screen = target;
    if (disposal === 2) for (let y = y0; y < y1; y++) screen.fill(T, y * W + x0, y * W + x1);
    current = following;
    onProgress((i + 1) / FRAMES);
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  push(0x3b);
  return new Blob([new Uint8Array(bytes)], { type: "image/gif" });
}
