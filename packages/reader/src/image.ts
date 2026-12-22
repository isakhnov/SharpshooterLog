/** An RGBA image, as from canvas getImageData or a decoded PNG. */
export interface Img {
  width: number;
  height: number;
  data: Uint8Array | Uint8ClampedArray;
}

export interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

export const px = (im: Img, x: number, y: number): [number, number, number] => {
  const i = (y * im.width + x) * 4;
  return [im.data[i], im.data[i + 1], im.data[i + 2]];
};

/** A boolean mask over the image. */
export interface Mask {
  width: number;
  height: number;
  on: Uint8Array;
}

export function mask(im: Img, test: (r: number, g: number, b: number) => boolean, box?: Box): Mask {
  const m = new Uint8Array(im.width * im.height);
  const b = box ?? { x0: 0, y0: 0, x1: im.width, y1: im.height };
  for (let y = b.y0; y < b.y1; y++)
    for (let x = b.x0; x < b.x1; x++) {
      const i = y * im.width + x;
      if (test(im.data[i * 4], im.data[i * 4 + 1], im.data[i * 4 + 2])) m[i] = 1;
    }
  return { width: im.width, height: im.height, on: m };
}

export interface Comp extends Box {
  area: number;
  sx: number;
  sy: number;
  pixels: Int32Array;
}

/** 8-connected components of a mask. */
export function components(m: Mask, minArea = 1): Comp[] {
  const { width: W, height: H, on } = m;
  const seen = new Uint8Array(W * H);
  const out: Comp[] = [];
  const stack = new Int32Array(W * H);
  for (let s = 0; s < W * H; s++) {
    if (!on[s] || seen[s]) continue;
    let n = 0;
    let top = 0;
    stack[top++] = s;
    seen[s] = 1;
    const pix: number[] = [];
    let x0 = W, y0 = H, x1 = 0, y1 = 0, sx = 0, sy = 0;
    while (top) {
      const p = stack[--top];
      pix.push(p);
      n++;
      const x = p % W, y = (p - x) / W;
      sx += x; sy += y;
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
          const q = Y * W + X;
          if (on[q] && !seen[q]) { seen[q] = 1; stack[top++] = q; }
        }
    }
    if (n >= minArea) out.push({ x0, y0, x1: x1 + 1, y1: y1 + 1, area: n, sx: sx / n, sy: sy / n, pixels: Int32Array.from(pix) });
  }
  return out;
}

/**
 * A black-on-white copy of part of the image for text recognition, scaled up. `ink` gives how much
 * of a source pixel is text, 0 to 1, so anti-aliased edges stay grey; scaling is bilinear. The same
 * input always gives the same pixels.
 */
export function inkCrop(im: Img, b: Box, ink: (r: number, g: number, b: number) => number, scale = 3, pad = 8): Img {
  const bw = b.x1 - b.x0, bh = b.y1 - b.y0;
  const lv = new Float32Array(bw * bh);
  for (let y = 0; y < bh; y++)
    for (let x = 0; x < bw; x++) {
      const sx = b.x0 + x, sy = b.y0 + y;
      if (sx < 0 || sy < 0 || sx >= im.width || sy >= im.height) continue;
      const [r, g, bl] = px(im, sx, sy);
      lv[y * bw + x] = Math.max(0, Math.min(1, ink(r, g, bl)));
    }
  const w = bw * scale + pad * 2, h = bh * scale + pad * 2;
  const d = new Uint8Array(w * h * 4).fill(255);
  for (let y = 0; y < bh * scale; y++)
    for (let x = 0; x < bw * scale; x++) {
      const fx = Math.max(0, Math.min(bw - 1, (x + 0.5) / scale - 0.5)), fy = Math.max(0, Math.min(bh - 1, (y + 0.5) / scale - 0.5));
      const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(bw - 1, x0 + 1), y1 = Math.min(bh - 1, y0 + 1);
      const ax = fx - x0, ay = fy - y0;
      const v = (lv[y0 * bw + x0] * (1 - ax) + lv[y0 * bw + x1] * ax) * (1 - ay) + (lv[y1 * bw + x0] * (1 - ax) + lv[y1 * bw + x1] * ax) * ay;
      const o = ((y + pad) * w + x + pad) * 4;
      d[o] = d[o + 1] = d[o + 2] = Math.round(255 * (1 - v));
    }
  return { width: w, height: h, data: d };
}
