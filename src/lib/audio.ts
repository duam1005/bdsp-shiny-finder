/**
 * Countdown beeps via Web Audio. iOS Safari only plays audio after a user gesture,
 * so unlock() must be called from a tap handler. Beeps are scheduled on the audio clock
 * (sample-accurate) instead of setTimeout.
 */
let ctx: AudioContext | null = null;

export function unlockAudio(): boolean {
  try {
    const AC = window.AudioContext ?? (window as any).webkitAudioContext;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    // play a silent buffer to fully unlock on iOS
    const b = ctx.createBuffer(1, 1, 22050);
    const s = ctx.createBufferSource();
    s.buffer = b;
    s.connect(ctx.destination);
    s.start(0);
    return true;
  } catch {
    return false;
  }
}

export function audioReady(): boolean {
  return !!ctx && ctx.state === 'running';
}

/** Schedule a beep at performance.now()-time `atMs`. Returns a cancel function. */
export function beepAt(atMs: number, freq = 880, durMs = 80, gain = 0.4): () => void {
  if (!ctx) return () => {};
  const c = ctx;
  const latency = (c.outputLatency || c.baseLatency || 0) as number;
  const when = c.currentTime + (atMs - performance.now()) / 1000 - latency;
  if (when < c.currentTime - 0.05) return () => {};
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, when);
  g.gain.linearRampToValueAtTime(gain, when + 0.005);
  g.gain.setValueAtTime(gain, when + durMs / 1000 - 0.01);
  g.gain.linearRampToValueAtTime(0, when + durMs / 1000);
  osc.connect(g).connect(c.destination);
  osc.start(Math.max(when, c.currentTime));
  osc.stop(Math.max(when, c.currentTime) + durMs / 1000 + 0.02);
  return () => {
    try {
      osc.stop();
    } catch {
      /* already stopped */
    }
  };
}

/** 3-2-1 short beeps then a long high beep exactly at `atMs`. */
export function scheduleCountdown(atMs: number): () => void {
  const cancels = [3, 2, 1].map((s) => beepAt(atMs - s * 1000, 660, 70));
  cancels.push(beepAt(atMs, 1320, 220, 0.6));
  return () => cancels.forEach((c) => c());
}
