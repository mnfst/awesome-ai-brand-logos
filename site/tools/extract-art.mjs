#!/usr/bin/env node
// Cuts the pixel sunglasses, one heart and the title out of the light banner
// (.github/banner-light.png), which is the only source of this art.
//   node site/tools/extract-art.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';

const root = new URL('../../', import.meta.url);
const banner = PNG.sync.read(readFileSync(new URL('.github/banner-light.png', root)));
const OUTLINE = [22, 14, 56];
const lum = (d, i) => 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];

// Copies a box of the banner and makes everything outside the dark outline transparent.
function cut(x0, y0, w, h) {
  const out = new PNG({ width: w, height: h });
  PNG.bitblt(banner, out, x0, y0, w, h, 0, 0);
  const d = out.data;
  const gone = new Uint8Array(w * h);
  const stack = [];
  const push = (x, y) => {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const k = y * w + x;
    if (gone[k] || lum(d, k * 4) < 105) return;
    gone[k] = 1;
    stack.push(k);
  };
  for (let x = 0; x < w; x++) { push(x, 0); push(x, h - 1); }
  for (let y = 0; y < h; y++) { push(0, y); push(w - 1, y); }
  while (stack.length) {
    const k = stack.pop();
    const x = k % w, y = (k - x) / w;
    push(x + 1, y); push(x - 1, y); push(x, y + 1); push(x, y - 1);
  }
  // The edge pixels blend the outline with the sky: keep the outline colour, fade its alpha.
  for (let pass = 0; pass < 2; pass++) {
    const edge = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      if (gone[k]) continue;
      const near = (x > 0 && gone[k - 1]) || (x < w - 1 && gone[k + 1]) || (y > 0 && gone[k - w]) || (y < h - 1 && gone[k + w]);
      if (near && lum(d, k * 4) > 40) edge.push(k);
    }
    for (const k of edge) {
      const l = lum(d, k * 4);
      const alpha = Math.max(0, Math.min(1, (230 - l) / 200));
      d[k * 4] = OUTLINE[0]; d[k * 4 + 1] = OUTLINE[1]; d[k * 4 + 2] = OUTLINE[2]; d[k * 4 + 3] = Math.round(255 * alpha);
      if (alpha < 0.15) gone[k] = 1;
    }
  }
  for (let k = 0; k < w * h; k++) if (gone[k]) d[k * 4 + 3] = 0;
  return out;
}
const save = (png, name) => writeFileSync(new URL(`site/src/art/${name}`, root), PNG.sync.write(png));
const isPink = (d, i) => d[i] > 150 && d[i] - d[i + 1] > 40 && d[i] > d[i + 2];
// Anything of a heart, its soft edge included: redder than the lens.
const isHeart = (d, i) => d[i] > 50 && d[i] > d[i + 2] * 0.9;

// The sunglasses as drawn, then the same without their hearts, and one heart alone.
const G = { x: 770, y: 44, w: 620, h: 350 };
const glasses = cut(G.x, G.y, G.w, G.h);
save(glasses, 'glasses-hearts.png');
const heart = new PNG({ width: 150, height: 130 });
const H = { x: 100, y: 185 }; // the left heart, inside the cut
const LENS = [30, 16, 66];
const boxes = [[H.x, H.y, 150, 130], [G.w - H.x - 150 - 6, H.y, 156, 130]];
boxes.forEach(([bx, by, bw, bh], n) => {
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const i = ((by + y) * G.w + bx + x) * 4;
    if (!isHeart(glasses.data, i)) continue;
    if (n === 0 && x < 150 && isPink(glasses.data, i)) {
      const j = (y * 150 + x) * 4;
      heart.data[j] = glasses.data[i]; heart.data[j + 1] = glasses.data[i + 1]; heart.data[j + 2] = glasses.data[i + 2]; heart.data[j + 3] = 255;
    }
    glasses.data[i] = LENS[0]; glasses.data[i + 1] = LENS[1]; glasses.data[i + 2] = LENS[2];
  }
});
save(glasses, 'glasses.png');
save(heart, 'heart.png');
save(cut(180, 415, 1800, 185), 'title.png');
