/**
 * Self-contained template matching (no OpenCV.js download needed on iPhone).
 * matchTemplateMax computes OpenCV's TM_CCOEFF_NORMED score, maximised over all template
 * positions inside the search image — the same metric Project_Xs uses
 * (cv2.matchTemplate(roi, eye, cv2.TM_CCOEFF_NORMED) + minMaxLoc).
 */
export interface GrayImage {
  w: number;
  h: number;
  data: Float32Array; // luminance 0..255, row-major
}

/** RGBA → luminance with the BT.601 weights cv2.cvtColor(..., COLOR_RGB2GRAY) uses. */
export function toGray(rgba: Uint8ClampedArray | Uint8Array, w: number, h: number): GrayImage {
  const data = new Float32Array(w * h);
  for (let i = 0, j = 0; i < data.length; i++, j += 4) {
    data[i] = 0.299 * rgba[j] + 0.587 * rgba[j + 1] + 0.114 * rgba[j + 2];
  }
  return { w, h, data };
}

export function crop(img: GrayImage, x: number, y: number, w: number, h: number): GrayImage {
  const data = new Float32Array(w * h);
  for (let r = 0; r < h; r++) data.set(img.data.subarray((y + r) * img.w + x, (y + r) * img.w + x + w), r * w);
  return { w, h, data };
}

export interface MatchResult {
  score: number;
  x: number;
  y: number;
}

export function matchTemplateMax(img: GrayImage, tpl: GrayImage): MatchResult {
  const { w: tw, h: th } = tpl;
  const n = tw * th;
  let tMean = 0;
  for (let i = 0; i < n; i++) tMean += tpl.data[i];
  tMean /= n;
  const t0 = new Float32Array(n);
  let tNorm = 0;
  for (let i = 0; i < n; i++) {
    t0[i] = tpl.data[i] - tMean;
    tNorm += t0[i] * t0[i];
  }
  let best: MatchResult = { score: -Infinity, x: 0, y: 0 };
  for (let y = 0; y + th <= img.h; y++) {
    for (let x = 0; x + tw <= img.w; x++) {
      let sum = 0;
      let sumSq = 0;
      let cross = 0;
      for (let r = 0; r < th; r++) {
        const base = (y + r) * img.w + x;
        const tb = r * tw;
        for (let c = 0; c < tw; c++) {
          const v = img.data[base + c];
          sum += v;
          sumSq += v * v;
          cross += v * t0[tb + c];
        }
      }
      const iVar = sumSq - (sum * sum) / n;
      const denom = Math.sqrt(Math.max(iVar, 0) * tNorm);
      // OpenCV returns 1 for a perfectly flat match region only when both are flat; treat flat as no match
      const score = denom > 1e-6 ? cross / denom : 0;
      if (score > best.score) best = { score, x, y };
    }
  }
  return best;
}

/** True when two gray images are pixel-identical (duplicate camera frame — Project_Xs skips these). */
export function sameImage(a: GrayImage | null, b: GrayImage): boolean {
  if (!a || a.w !== b.w || a.h !== b.h) return false;
  for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) return false;
  return true;
}
