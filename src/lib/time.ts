/** High-resolution epoch milliseconds (performance clock, survives as epoch across reloads). */
export const nowMs = (): number => performance.timeOrigin + performance.now();
export const perfToEpoch = (t: number): number => performance.timeOrigin + t;
export const epochToPerf = (t: number): number => t - performance.timeOrigin;

export function fmtCountdown(ms: number): string {
  const neg = ms < 0;
  const a = Math.abs(ms);
  const h = Math.floor(a / 3600000);
  const m = Math.floor((a % 3600000) / 60000);
  const s = Math.floor((a % 60000) / 1000);
  const msPart = Math.floor(a % 1000);
  const mm = h > 0 ? `${h}:${String(m).padStart(2, '0')}:` : m > 0 ? `${m}:` : '';
  return `${neg ? '-' : ''}${mm}${h > 0 || m > 0 ? String(s).padStart(2, '0') : s}.${String(msPart).padStart(3, '0')}`;
}

export function fmtDuration(sec: number): string {
  if (!isFinite(sec)) return '-';
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = Math.floor(sec % 60);
  return h ? `${h}시간 ${m}분` : m ? `${m}분 ${s}초` : `${s}초`;
}
