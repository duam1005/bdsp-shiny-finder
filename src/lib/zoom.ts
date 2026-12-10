/** preview magnification steps (display only: the analysis always uses the full-resolution frame) */
export const ZOOM_STEPS = [1, 1.5, 2, 3, 4, 6];

/**
 * Where the zoomed preview stage goes: translate (in % of the stage) so that normalized point (cx, cy) is in the
 * middle of the view, clamped so the picture always fills the view. Used with transform-origin 0 0.
 */
export function zoomTransform(z: number, cx: number, cy: number): { tx: number; ty: number } {
  const t = (c: number) => Math.min(0, Math.max((1 - z) * 100, (0.5 - z * c) * 100));
  return { tx: z <= 1 ? 0 : t(cx), ty: z <= 1 ? 0 : t(cy) };
}

/** A point on the zoomed stage back in normalized video coordinates (inverse of the transform). */
export function viewToVideo(z: number, cx: number, cy: number, vx: number, vy: number): { x: number; y: number } {
  const { tx, ty } = zoomTransform(z, cx, cy);
  return { x: (vx - tx / 100) / z, y: (vy - ty / 100) / z };
}
