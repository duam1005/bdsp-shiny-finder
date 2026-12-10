import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CameraController, DEFAULT_CAMERA_PREFS, constraintLadder, diagnoseCamera, EMPTY_INFO,
  type BreakReason, type CamDeps, type CameraPrefs, type DeviceLike, type FrameCounters,
} from '../src/vision/cameraController';
import {
  STILL_MS, StillDetector, baseLabel, classifySource, compatChecks, detectPlatform, findForcedDevice, frameDiff, pickPreferredCamera,
  type Features,
} from '../src/vision/sources';
import { analyzeLatency, type Flip, type Sample } from '../src/vision/latency';
import { latencyFor } from '../src/state/store';
import { viewToVideo, zoomTransform } from '../src/lib/zoom';

// ------------------------------------------------------------------------------------------- device names

const PC: DeviceLike[] = [
  { deviceId: 'int', label: 'Integrated Camera (04f2:b6dd)', kind: 'videoinput' },
  { deviceId: 'obs', label: 'OBS Virtual Camera', kind: 'videoinput' },
  { deviceId: 'iri', label: 'Iriun Webcam', kind: 'videoinput' },
  { deviceId: 'camo', label: 'Camo', kind: 'videoinput' },
  { deviceId: 'mic', label: 'Microphone (Realtek)', kind: 'audioinput' },
];

describe('source names (Windows labels)', () => {
  it('classifies Camo, Iriun, OBS and other cameras', () => {
    expect(classifySource('Camo')).toBe('camo');
    expect(classifySource('Iriun Webcam')).toBe('iriun');
    expect(classifySource('Iriun Webcam #2')).toBe('iriun');
    expect(classifySource('OBS Virtual Camera')).toBe('obs');
    expect(classifySource('OBS-Camera')).toBe('obs');
    expect(classifySource('Integrated Camera (04f2:b6dd)')).toBe('builtin');
    expect(classifySource('HD Webcam')).toBe('builtin');
    expect(classifySource('Back Camera')).toBe('iphone');
    expect(classifySource('후면 카메라')).toBe('iphone');
    expect(classifySource('Logitech BRIO')).toBe('other');
    expect(classifySource('Camouflage Cam')).toBe('other');
    expect(classifySource('')).toBe('other');
  });

  it('strips the USB id Chrome appends', () => {
    expect(baseLabel('Integrated Camera (04f2:b6dd)')).toBe('Integrated Camera');
    expect(baseLabel('Camo')).toBe('Camo');
  });

  it('automatic choice on a PC prefers a phone virtual camera over the laptop webcam (Camo → Iriun → OBS)', () => {
    expect(pickPreferredCamera(PC)).toBe('camo');
    expect(pickPreferredCamera(PC.filter((d) => d.deviceId !== 'camo'))).toBe('iri');
    expect(pickPreferredCamera(PC.filter((d) => d.deviceId === 'int' || d.deviceId === 'obs'))).toBe('obs');
    expect(pickPreferredCamera(PC.filter((d) => d.deviceId === 'int'))).toBeNull();
  });

  it('iPhone still gets the single wide rear lens', () => {
    expect(pickPreferredCamera([
      { deviceId: 'dual', label: 'Back Dual Wide Camera', kind: 'videoinput' },
      { deviceId: 'main', label: 'Back Camera', kind: 'videoinput' },
    ])).toBe('main');
  });

  it('finds a forced device again by its label when the id changed', () => {
    expect(findForcedDevice(PC, 'camo', 'Camo')).toBe('camo');
    expect(findForcedDevice([{ deviceId: 'new-id', label: 'Camo', kind: 'videoinput' }], 'old-id', 'Camo')).toBe('new-id');
    expect(findForcedDevice([{ deviceId: 'n', label: 'Integrated Camera (1111:2222)', kind: 'videoinput' }], 'o', 'Integrated Camera (04f2:b6dd)')).toBe('n');
    expect(findForcedDevice(PC, 'gone', 'Some Capture Card')).toBeNull();
    // no labels yet (permission not granted): trust the id
    expect(findForcedDevice([{ deviceId: '', label: '', kind: 'videoinput' }], 'camo', 'Camo')).toBe('camo');
  });
});

// ------------------------------------------------------------------------------------------- platform

const WIN_CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const WIN_EDGE = WIN_CHROME + ' Edg/131.0.2903.70';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const IPAD = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15';

const ALL: Features = {
  secure: true, getUserMedia: true, enumerateDevices: true, rvfc: true, moduleWorker: true, wakeLock: true,
  playbackQuality: true, trackStats: true, audio: true, cameraPermission: 'granted', devices: PC,
};

describe('browser detection and compatibility checks', () => {
  it('detects Windows Chrome and Edge (UA string and UA client hints)', () => {
    expect(detectPlatform(WIN_CHROME)).toEqual({ os: 'windows', browser: 'chrome', version: 131, desktop: true });
    expect(detectPlatform(WIN_EDGE)).toEqual({ os: 'windows', browser: 'edge', version: 131, desktop: true });
    const hints = { platform: 'Windows', mobile: false, brands: [{ brand: 'Not)A;Brand', version: '99' }, { brand: 'Microsoft Edge', version: '133' }, { brand: 'Chromium', version: '133' }] };
    expect(detectPlatform(WIN_CHROME, hints)).toMatchObject({ os: 'windows', browser: 'edge', version: 133 });
  });

  it('detects iPhone and iPad Safari (iPadOS reports a Mac UA)', () => {
    expect(detectPlatform(IPHONE)).toMatchObject({ os: 'ios', browser: 'safari', desktop: false });
    expect(detectPlatform(IPAD, null, 5)).toMatchObject({ os: 'ios', desktop: false });
    expect(detectPlatform(IPAD, null, 0)).toMatchObject({ os: 'mac', desktop: true });
  });

  it('Windows Chrome/Edge with every feature: no failures, virtual cameras listed', () => {
    for (const ua of [WIN_CHROME, WIN_EDGE]) {
      const c = compatChecks(detectPlatform(ua), ALL);
      expect(c.filter((x) => x.status !== 'ok')).toEqual([]);
      expect(c.find((x) => x.id === 'devices')!.detail).toContain('Camo');
      expect(c.find((x) => x.id === 'devices')!.detail).toContain('OBS Virtual Camera');
    }
  });

  it('flags old versions, http, blocked permission, no module worker and missing virtual cameras', () => {
    const old = compatChecks(detectPlatform(WIN_CHROME.replace('131.0', '100.0')), ALL);
    expect(old.find((x) => x.id === 'browser')!.status).toBe('warn');
    const bad = compatChecks(detectPlatform(WIN_CHROME), {
      ...ALL, secure: false, cameraPermission: 'denied', moduleWorker: false, devices: [PC[0]],
    });
    expect(bad.find((x) => x.id === 'secure')!.status).toBe('fail');
    expect(bad.find((x) => x.id === 'perm')!.status).toBe('fail');
    expect(bad.find((x) => x.id === 'worker')!.status).toBe('fail');
    expect(bad.find((x) => x.id === 'devices')!.status).toBe('warn');
  });

  it('Firefox on Windows is told to use Chrome or Edge', () => {
    const ff = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0';
    expect(compatChecks(detectPlatform(ff), ALL).find((x) => x.id === 'browser')).toMatchObject({ status: 'warn' });
  });
});

// ------------------------------------------------------------------------------------------- still picture

describe('still picture (frames arrive, picture never changes)', () => {
  it('a live picture (sensor noise) is never still', () => {
    const d = new StillDetector();
    for (let t = 0; t < 20_000; t += 16.7) expect(d.push(t, 3)).toBeNull();
    expect(d.still).toBe(false);
  });

  it('a pixel-identical picture for STILL_MS is still; moving again ends it', () => {
    const d = new StillDetector();
    const ev: (string | null)[] = [];
    let t = 0;
    for (; t < STILL_MS + 500; t += 33) ev.push(d.push(t, 0));
    expect(ev.filter(Boolean)).toEqual(['start']);
    expect(d.still).toBe(true);
    expect(d.push(t, 40)).toBe('end');
    expect(d.still).toBe(false);
  });

  it('short identical runs (static game scene between blinks through a compressed feed) are not still', () => {
    const d = new StillDetector();
    for (let t = 0; t < 30_000; t += 33) expect(d.push(t, Math.floor(t / 1000) % 3 === 0 ? 1 : 0)).toBeNull();
  });

  it('frameDiff counts changed samples and the mean', () => {
    expect(frameDiff(null, [10, 20])).toEqual({ changed: 2, mean: 15 });
    expect(frameDiff([10, 20], [11, 20]).changed).toBe(0); // ±2 tolerated
    expect(frameDiff([10, 20], [14, 20]).changed).toBe(1);
  });
});

// ------------------------------------------------------------------------------------------- latency test

function synth(delay: number, opts: { jitter?: number; contrast?: number; miss?: boolean } = {}) {
  const flips: Flip[] = [];
  const samples: Sample[] = [];
  let white = false;
  for (let i = 0; i < 14; i++) {
    white = !white;
    flips.push({ time: 1200 + i * 700, white });
  }
  const level = (t: number) => {
    let w = false;
    for (const f of flips) if (f.time + delay <= t) w = f.white;
    return w;
  };
  let seed = 7;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff - 0.5);
  for (let t = 0; t < 1200 + 14 * 700 + 800; t += 1000 / 30) {
    if (opts.miss && t > 3000) break;
    const ts = t + (opts.jitter ?? 0) * rnd();
    samples.push({ time: ts, mean: (level(t) ? 40 + (opts.contrast ?? 120) : 40) + 2 * rnd() });
  }
  return { flips, samples };
}

describe('video delay test (screen flashes)', () => {
  it('finds the delay of the whole chain within one frame', () => {
    for (const d of [60, 120, 250]) {
      const { flips, samples } = synth(d);
      const r = analyzeLatency(flips, samples);
      expect(r.ok).toBe(true);
      expect(Math.abs(r.delayMs - d)).toBeLessThanOrEqual(34);
      expect(r.seen).toBe(14);
    }
  });

  it('refuses when the camera does not see the screen (no contrast) or misses most flashes', () => {
    expect(analyzeLatency(...Object.values(synth(100, { contrast: 3 })) as [Flip[], Sample[]]).ok).toBe(false);
    expect(analyzeLatency(...Object.values(synth(100, { miss: true })) as [Flip[], Sample[]]).ok).toBe(false);
    expect(analyzeLatency([], []).ok).toBe(false);
  });
});

describe('per-source video delay', () => {
  it('uses the value saved for the source, else the general one', () => {
    const s = { cameraLatencyMs: 80, videoDelayMs: { camo: 140, obs: 0 } };
    expect(latencyFor(s, 'camo')).toBe(140);
    expect(latencyFor(s, 'obs')).toBe(0);
    expect(latencyFor(s, 'iriun')).toBe(80);
    expect(latencyFor(s, null)).toBe(80);
  });
});

describe('preview zoom', () => {
  it('centres the chosen point and never shows outside the picture', () => {
    expect(zoomTransform(1, 0.2, 0.2)).toEqual({ tx: 0, ty: 0 });
    expect(zoomTransform(2, 0.5, 0.5)).toEqual({ tx: -50, ty: -50 });
    expect(zoomTransform(2, 0, 1)).toEqual({ tx: 0, ty: -100 });
    const z = zoomTransform(4, 0.7, 0.3);
    expect(z.tx).toBeCloseTo(-230);
    expect(z.ty).toBeCloseTo(-70);
  });

  it('a point in the zoomed view maps back to the right video position (eye box drawn while zoomed)', () => {
    // view centre shows the zoom centre
    const p = viewToVideo(4, 0.7, 0.3, 0.5, 0.5);
    expect(p.x).toBeCloseTo(0.7);
    expect(p.y).toBeCloseTo(0.3);
  });
});

// ------------------------------------------------------------------------------------------- controller with virtual cameras

class Track {
  readyState = 'live';
  constructor(public label: string, public settings: { width?: number; height?: number; frameRate?: number; deviceId?: string }) {}
  stop() {
    this.readyState = 'ended';
  }
  getSettings() {
    return this.settings;
  }
  addEventListener() {}
  removeEventListener() {}
}

function pc(opts: { devices?: DeviceLike[]; prefs?: Partial<CameraPrefs>; failIds?: string[]; counters?: () => FrameCounters } = {}) {
  let prefs: CameraPrefs = { ...DEFAULT_CAMERA_PREFS, lock: false, ...opts.prefs };
  const devices = opts.devices ?? PC;
  const opened: string[] = [];
  const tracks: Track[] = [];
  const deps: CamDeps = {
    getUserMedia: async (c) => {
      const v = c.video as MediaTrackConstraints;
      const id = (v?.deviceId as { exact?: string } | undefined)?.exact ?? 'int'; // browser default = laptop webcam
      if (opts.failIds?.includes(id) || !devices.some((d) => d.deviceId === id)) throw Object.assign(new Error('x'), { name: 'OverconstrainedError' });
      opened.push(id);
      const d = devices.find((x) => x.deviceId === id)!;
      const t = new Track(d.label, { width: 1920, height: 1080, frameRate: 30, deviceId: id });
      tracks.push(t);
      return { getVideoTracks: () => [t], getTracks: () => [t] };
    },
    enumerateDevices: async () => devices,
    attach: async () => {},
    replay: async () => {},
    detach: () => {},
    loadPrefs: () => prefs,
    savePrefs: (p) => {
      prefs = p;
    },
    frameCounters: opts.counters,
  };
  const ctl = new CameraController(deps, (e) => (e as Error)?.name ?? String(e));
  const breaks: BreakReason[] = [];
  ctl.onBreak = (r) => breaks.push(r);
  return { ctl, opened, tracks, breaks, prefs: () => prefs };
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('input device selection (CameraController)', () => {
  it('a forced device is the only one in the constraint ladder (no silent fallback to another camera)', () => {
    const ladder = constraintLadder({ ...DEFAULT_CAMERA_PREFS, forcedId: 'camo' });
    expect(ladder.length).toBeGreaterThan(1);
    for (const c of ladder) expect((c.video as MediaTrackConstraints).deviceId).toEqual({ exact: 'camo' });
  });

  it('automatic choice on a PC opens Camo instead of the laptop webcam and reports the source', async () => {
    const s = pc();
    await s.ctl.start();
    expect(s.ctl.status).toBe('live');
    expect(s.ctl.info.label).toBe('Camo');
    expect(s.ctl.info.source).toBe('camo');
    expect(s.ctl.info.forced).toBe(false);
    expect(s.ctl.info.reportedFps).toBe(30);
    expect(s.tracks.filter((t) => t.readyState === 'live').length).toBe(1);
  });

  it('forcing OBS opens exactly OBS; releasing the force goes back to automatic (Camo)', async () => {
    const s = pc();
    await s.ctl.start();
    await s.ctl.selectDevice('obs', 'OBS Virtual Camera');
    expect(s.ctl.status).toBe('live');
    expect(s.ctl.info.source).toBe('obs');
    expect(s.ctl.info.forced).toBe(true);
    expect(s.prefs().forcedId).toBe('obs');
    expect(s.breaks).toContain('reconnect');
    await s.ctl.selectDevice(null);
    expect(s.prefs().forcedId).toBeNull();
    expect(s.ctl.info.source).toBe('camo');
    expect(s.ctl.info.forced).toBe(false);
    expect(s.tracks.filter((t) => t.readyState === 'live').length).toBe(1);
  });

  it('choosing a device while the camera is off only saves it', async () => {
    const s = pc();
    await s.ctl.selectDevice('iri', 'Iriun Webcam');
    expect(s.ctl.status).toBe('off');
    expect(s.opened).toEqual([]);
    await s.ctl.start();
    expect(s.opened).toEqual(['iri']);
  });

  it('a forced device that disappeared fails with ForcedMissing instead of opening the laptop webcam', async () => {
    const s = pc({ prefs: { forcedId: 'iri', forcedLabel: 'Iriun Webcam' }, devices: PC.filter((d) => d.deviceId !== 'iri') });
    await s.ctl.start();
    expect(s.ctl.status).toBe('failed');
    expect(s.ctl.error).toBe('ForcedMissing');
    expect(s.opened).toEqual([]);
  });

  it('a forced device that is listed but cannot be opened also fails with ForcedMissing', async () => {
    const s = pc({ prefs: { forcedId: 'obs', forcedLabel: 'OBS Virtual Camera' }, failIds: ['obs'] });
    await s.ctl.start();
    expect(s.ctl.status).toBe('failed');
    expect(s.ctl.error).toBe('ForcedMissing');
    expect(s.opened).toEqual([]);
  });

  it('a forced device with a new id is found by its label and the new id is saved', async () => {
    const devices = [{ deviceId: 'camo-new', label: 'Camo', kind: 'videoinput' }, PC[0]];
    const s = pc({ prefs: { forcedId: 'camo-old', forcedLabel: 'Camo' }, devices });
    await s.ctl.start();
    expect(s.ctl.status).toBe('live');
    expect(s.opened).toEqual(['camo-new']);
    expect(s.prefs().forcedId).toBe('camo-new');
  });

  it('"카메라 초기화" keeps the forced device', async () => {
    const s = pc({ prefs: { forcedId: 'obs', forcedLabel: 'OBS Virtual Camera' } });
    await s.ctl.start();
    await s.ctl.reset();
    expect(s.prefs().forcedId).toBe('obs');
    expect(s.ctl.info.source).toBe('obs');
  });
});

describe('frozen picture and dropped frames from a virtual camera', () => {
  it('a still picture while frames keep coming breaks a measurement once and shows in the info', async () => {
    const s = pc();
    await s.ctl.start();
    let t = 0;
    for (; t < 1000; t += 33) s.ctl.noteContent(t, 50); // moving
    for (; t < 1000 + STILL_MS + 400; t += 33) s.ctl.noteContent(t, 0); // Iriun lost the phone: same picture
    expect(s.breaks.filter((b) => b === 'still')).toHaveLength(1);
    expect(s.ctl.info.still).toBe(true);
    expect(diagnoseCamera(s.ctl.refreshInfo(), 'live').grade).toBe('bad');
    s.ctl.noteContent(t, 80);
    expect(s.ctl.info.still).toBe(false);
    expect(s.ctl.status).toBe('live'); // reopening the camera would not help: no reconnect loop
  });

  it('browser drop counters are counted from when the stream went live', async () => {
    let c: FrameCounters = { videoDropped: 40, videoTotal: 1000, trackDiscarded: 5, trackTotal: 1000 };
    const s = pc({ counters: () => c });
    await s.ctl.start();
    expect(s.ctl.refreshInfo().browserDrops).toBe(0);
    c = { videoDropped: 43, videoTotal: 1200, trackDiscarded: 9, trackTotal: 1200 };
    expect(s.ctl.refreshInfo().browserDrops).toBe(7);
  });

  it('no browser counters → null (not shown as 0)', async () => {
    const s = pc();
    await s.ctl.start();
    expect(s.ctl.refreshInfo().browserDrops).toBeNull();
  });

  it('diagnosis notes a virtual camera delivering far fewer frames than it reports', () => {
    const d = diagnoseCamera({ ...EMPTY_INFO, width: 1920, height: 1080, measuredFps: 18, reportedFps: 60, source: 'iriun' }, 'live');
    expect(d.grade).toBe('bad');
    expect(d.notes.join(' ')).toContain('60fps');
  });
});
