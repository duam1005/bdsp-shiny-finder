import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CameraController, DEFAULT_CAMERA_PREFS, EyeTracker, FrameStats, STALL_MS, constraintLadder, continuityImpact, diagnoseCamera,
  pickLockConstraints, pickMainCamera, roiMatchesOrientation, shouldDropTo30,
  type BreakReason, type CamDeps, type CameraPrefs, type DeviceLike,
} from '../src/vision/cameraController';

// ------------------------------------------------------------------------------------------- fakes

class FakeTrack {
  readyState = 'live';
  stops = 0;
  private ls: Record<string, (() => void)[]> = {};
  applied: MediaTrackConstraints[] = [];
  constructor(
    public settings: { width?: number; height?: number; frameRate?: number; deviceId?: string },
    public label = 'Back Camera',
    public caps?: Record<string, unknown>,
  ) {}
  stop() {
    this.readyState = 'ended';
    this.stops++;
  }
  getSettings() {
    return this.settings;
  }
  getCapabilities = () => this.caps ?? {};
  async applyConstraints(c: MediaTrackConstraints) {
    this.applied.push(c);
  }
  addEventListener(t: string, f: () => void) {
    (this.ls[t] ??= []).push(f);
  }
  removeEventListener(t: string, f: () => void) {
    this.ls[t] = (this.ls[t] ?? []).filter((x) => x !== f);
  }
  fire(t: string) {
    this.readyState = 'ended';
    (this.ls[t] ?? []).forEach((f) => f());
  }
}

function fakeStream(t: FakeTrack) {
  return { getVideoTracks: () => [t], getTracks: () => [t] };
}

function setup(opts: {
  gum?: (c: MediaStreamConstraints, n: number) => Promise<FakeTrack>;
  attach?: (n: number) => Promise<void>;
  devices?: DeviceLike[];
  prefs?: Partial<CameraPrefs>;
  probe?: () => { paused: boolean; visible: boolean };
  nudge?: () => Promise<void>;
} = {}) {
  let prefs: CameraPrefs = { ...DEFAULT_CAMERA_PREFS, lock: false, ...opts.prefs };
  const tracks: FakeTrack[] = [];
  const calls: MediaStreamConstraints[] = [];
  let attaches = 0;
  let detaches = 0;
  const deps: CamDeps = {
    getUserMedia: async (c) => {
      calls.push(c);
      const t = opts.gum ? await opts.gum(c, calls.length) : new FakeTrack({ width: 1920, height: 1080, frameRate: 60, deviceId: 'main' });
      tracks.push(t);
      return fakeStream(t);
    },
    enumerateDevices: async () => opts.devices ?? [{ deviceId: 'main', label: 'Back Camera', kind: 'videoinput' }],
    attach: async () => {
      attaches++;
      if (opts.attach) await opts.attach(attaches);
    },
    replay: async () => {},
    detach: () => {
      detaches++;
    },
    loadPrefs: () => prefs,
    savePrefs: (p) => {
      prefs = p;
    },
    probe: opts.probe,
    nudge: opts.nudge,
  };
  const ctl = new CameraController(deps, (e) => (e as Error)?.name ?? String(e));
  const breaks: BreakReason[] = [];
  ctl.onBreak = (r) => breaks.push(r);
  const liveTracks = () => tracks.filter((t) => t.readyState === 'live').length;
  return { ctl, tracks, calls, breaks, liveTracks, prefs: () => prefs, counts: () => ({ attaches, detaches }) };
}

/** deliver frames at `fps` for `ms` */
async function frames(ctl: CameraController, ms: number, fps = 60, w = 1920, h = 1080) {
  const step = 1000 / fps;
  for (let t = 0; t < ms; t += step) {
    await vi.advanceTimersByTimeAsync(step);
    ctl.noteFrame(performance.now(), w, h);
  }
}

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

// ------------------------------------------------------------------------------------------- tests

describe('camera start/stop', () => {
  it('repeated start and stop never leaves a stream running', async () => {
    const s = setup();
    for (let i = 0; i < 5; i++) {
      await s.ctl.start();
      expect(s.ctl.status).toBe('live');
      expect(s.liveTracks()).toBe(1);
      s.ctl.stop();
      expect(s.ctl.status).toBe('off');
      expect(s.liveTracks()).toBe(0);
    }
    expect(s.tracks.every((t) => t.stops >= 1)).toBe(true);
  });

  it('double-tapping "카메라 켜기" opens only one stream', async () => {
    const s = setup();
    const p1 = s.ctl.start();
    const p2 = s.ctl.start();
    expect(p1).toBe(p2);
    await p1;
    expect(s.calls.length).toBe(1);
    expect(s.liveTracks()).toBe(1);
  });

  it('a restart while the old start is still pending stops the stale stream (no collision)', async () => {
    let release!: () => void;
    const s = setup({ attach: (n) => (n === 1 ? new Promise<void>((r) => (release = r)) : Promise.resolve()) });
    const first = s.ctl.start();
    await vi.advanceTimersByTimeAsync(10);
    const second = s.ctl.reconnect();
    await second;
    release();
    await first;
    expect(s.ctl.status).toBe('live');
    expect(s.liveTracks()).toBe(1);
  });

  it('requests 1080p60 first, rear camera, ideal constraints only', () => {
    const l = constraintLadder(DEFAULT_CAMERA_PREFS);
    const v = l[0].video as MediaTrackConstraints;
    expect(v.width).toEqual({ ideal: 1920 });
    expect(v.height).toEqual({ ideal: 1080 });
    expect(v.frameRate).toEqual({ ideal: 60 });
    expect(v.facingMode).toEqual({ ideal: 'environment' });
    expect((l[1].video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30 });
    expect(l[l.length - 1].video).toBe(true);
    // a device that was unstable at 60 starts at 30
    expect((constraintLadder({ ...DEFAULT_CAMERA_PREFS, fpsCap: 30 })[0].video as MediaTrackConstraints).frameRate).toEqual({ ideal: 30 });
  });

  it('prefers the single wide lens over virtual multi-lens cameras', async () => {
    expect(pickMainCamera([
      { deviceId: 'tri', label: 'Back Triple Camera', kind: 'videoinput' },
      { deviceId: 'uw', label: 'Back Ultra Wide Camera', kind: 'videoinput' },
      { deviceId: 'w', label: 'Back Camera', kind: 'videoinput' },
    ])).toBe('w');
    expect(pickMainCamera([{ deviceId: 'k', label: '후면 카메라', kind: 'videoinput' }, { deviceId: 'd', label: '후면 듀얼 카메라', kind: 'videoinput' }])).toBe('k');
    expect(pickMainCamera([{ deviceId: 'x', label: '', kind: 'videoinput' }])).toBeNull();
    // iPhone mini (12/13 mini): wide + ultra wide + dual wide, no telephoto (labels as Safari reports them; not checked on a real phone)
    expect(pickMainCamera([
      { deviceId: 'front', label: 'Front Camera', kind: 'videoinput' },
      { deviceId: 'dw', label: 'Back Dual Wide Camera', kind: 'videoinput' },
      { deviceId: 'uw', label: 'Back Ultra Wide Camera', kind: 'videoinput' },
      { deviceId: 'w', label: 'Back Camera', kind: 'videoinput' },
    ])).toBe('w');
    expect(pickMainCamera([
      { deviceId: 'f', label: '전면 카메라', kind: 'videoinput' },
      { deviceId: 'dw', label: '후면 듀얼 광각 카메라', kind: 'videoinput' },
      { deviceId: 'uw', label: '후면 울트라 와이드 카메라', kind: 'videoinput' },
      { deviceId: 'w', label: '후면 카메라', kind: 'videoinput' },
    ])).toBe('w');
    // the controller switches to it once
    const s = setup({
      gum: async (c) => new FakeTrack({ width: 1920, height: 1080, deviceId: (c.video as { deviceId?: { exact: string } }).deviceId?.exact ?? 'triple' }),
      devices: [{ deviceId: 'triple', label: 'Back Triple Camera', kind: 'videoinput' }, { deviceId: 'main', label: 'Back Camera', kind: 'videoinput' }],
    });
    await s.ctl.start();
    expect(s.prefs().deviceId).toBe('main');
    expect((s.calls[s.calls.length - 1].video as MediaTrackConstraints).deviceId).toEqual({ exact: 'main' });
    expect(s.liveTracks()).toBe(1);
  });
});

describe('errors and recovery', () => {
  it('permission denied → failed with message; after allowing, "다시 연결" works', async () => {
    let deny = true;
    const s = setup({ gum: async () => {
      if (deny) throw Object.assign(new Error('denied'), { name: 'NotAllowedError' });
      return new FakeTrack({ width: 1920, height: 1080 });
    } });
    await s.ctl.start();
    expect(s.ctl.status).toBe('failed');
    expect(s.ctl.error).toBe('NotAllowedError');
    expect(s.calls.length).toBe(1); // no pointless retries down the ladder
    deny = false;
    await s.ctl.reconnect();
    expect(s.ctl.status).toBe('live');
  });

  it('black screen (no first frame) → next constraint, not a dead black video', async () => {
    const s = setup({ attach: async (n) => {
      if (n === 1) throw Object.assign(new Error('no frame'), { name: 'BlackScreen' });
    } });
    await s.ctl.start();
    expect(s.ctl.status).toBe('live');
    expect(s.calls.length).toBe(2);
    expect(s.liveTracks()).toBe(1);
  });

  it('autoplay blocked → "영상 시작" tap state, then live', async () => {
    const s = setup({ attach: async () => {
      throw Object.assign(new Error('autoplay'), { name: 'NotAllowedError' });
    } });
    await s.ctl.start();
    expect(s.ctl.status).toBe('needTap');
    await s.ctl.tapToPlay();
    expect(s.ctl.status).toBe('live');
  });

  it('frozen video → stalled → automatic reconnect, and the break is reported', async () => {
    const s = setup();
    await s.ctl.start();
    await frames(s.ctl, 1000);
    await vi.advanceTimersByTimeAsync(STALL_MS + 600); // no frames
    expect(s.breaks).toContain('stall');
    await vi.advanceTimersByTimeAsync(600); // backoff
    expect(s.ctl.status).toBe('live');
    expect(s.ctl.info.reconnects).toBeGreaterThanOrEqual(1);
    expect(s.liveTracks()).toBe(1);
  });

  it('gives up after 3 automatic reconnects and shows failed', async () => {
    const s = setup();
    await s.ctl.start();
    for (let i = 0; i < 6; i++) await vi.advanceTimersByTimeAsync(STALL_MS + 3500);
    expect(s.ctl.status).toBe('failed');
    expect(s.ctl.error).toBe('Stalled');
    expect(s.liveTracks()).toBe(0);
  });

  it('camera disconnected (track ended) → reconnect', async () => {
    const s = setup();
    await s.ctl.start();
    await frames(s.ctl, 300);
    s.tracks[0].fire('ended');
    expect(s.breaks).toContain('ended');
    await vi.advanceTimersByTimeAsync(600);
    expect(s.ctl.status).toBe('live');
    expect(s.tracks.length).toBe(2);
  });

  it('screen change: no frames off-screen is not a failure; coming back resumes the same stream', async () => {
    let nudges = 0;
    const s = setup({ nudge: async () => void nudges++ });
    await s.ctl.start();
    s.ctl.setActive(false);
    await vi.advanceTimersByTimeAsync(STALL_MS * 8); // iOS paused the hidden video
    expect(s.ctl.status).toBe('live');
    expect(s.calls.length).toBe(1);
    s.ctl.setActive(true);
    expect(nudges).toBe(1); // play() again, no new camera
    await frames(s.ctl, 1000);
    expect(s.ctl.status).toBe('live');
    expect(s.calls.length).toBe(1);
    expect(s.breaks).toEqual([]);
  });

  it('coming back and frames never resume → the watchdog reconnects then', async () => {
    const s = setup({ nudge: async () => {} });
    await s.ctl.start();
    s.ctl.setActive(false);
    await vi.advanceTimersByTimeAsync(STALL_MS * 2);
    s.ctl.setActive(true);
    await vi.advanceTimersByTimeAsync(STALL_MS + 1500 + 2500);
    expect(s.calls.length).toBe(2);
  });

  it('iPhone: video paused or scrolled off screen → never reopens the camera (no reset loop)', async () => {
    let probe = { paused: false, visible: false };
    let nudges = 0;
    const s = setup({ probe: () => probe, nudge: async () => void nudges++ });
    await s.ctl.start();
    await frames(s.ctl, 500);
    await vi.advanceTimersByTimeAsync(STALL_MS * 10); // 25 s without frames, video off screen
    expect(s.calls.length).toBe(1);
    expect(s.liveTracks()).toBe(1);
    expect(s.ctl.status).toBe('stalled');
    expect(s.ctl.info.stall).toBe('hidden');
    expect(s.breaks).toEqual(['stall']); // reported once (a running measurement must restart), not every check
    expect(nudges).toBe(0); // off screen: play() would be refused anyway
    probe = { paused: true, visible: true }; // scrolled back, still paused
    await vi.advanceTimersByTimeAsync(STALL_MS + 600);
    expect(s.ctl.info.stall).toBe('paused');
    expect(nudges).toBeGreaterThanOrEqual(1);
    probe = { paused: false, visible: true };
    await frames(s.ctl, 500);
    expect(s.ctl.status).toBe('live');
    expect(s.ctl.info.stall).toBeNull();
    expect(s.calls.length).toBe(1);
  });

  it('paused video whose play() is refused asks for a tap instead of reconnecting', async () => {
    const s = setup({ probe: () => ({ paused: true, visible: true }), nudge: async () => { throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); } });
    await s.ctl.start();
    await vi.advanceTimersByTimeAsync(STALL_MS + 600);
    expect(s.ctl.status).toBe('needTap');
    expect(s.calls.length).toBe(1);
  });

  it('visible, playing, but no frames → one soft resume, then a new stream', async () => {
    let nudges = 0;
    const s = setup({ probe: () => ({ paused: false, visible: true }), nudge: async () => void nudges++ });
    await s.ctl.start();
    await vi.advanceTimersByTimeAsync(STALL_MS + 600);
    expect(nudges).toBe(1);
    expect(s.calls.length).toBe(1);
    expect(s.ctl.info.stall).toBe('frozen');
    await vi.advanceTimersByTimeAsync(1500 + 600 + 600);
    expect(s.calls.length).toBe(2);
  });

  it('portrait frames while the settings say 1920×1080 are not a rotation', async () => {
    const s = setup();
    await s.ctl.start(); // FakeTrack settings 1920×1080
    await frames(s.ctl, 300, 60, 1080, 1920);
    expect(s.breaks).not.toContain('rotate');
  });

  it('back from background: ended tracks are replaced; a break is reported when hidden', async () => {
    const s = setup();
    await s.ctl.start();
    s.ctl.visibility(true);
    expect(s.breaks).toContain('background');
    s.tracks[0].readyState = 'ended';
    s.ctl.visibility(false);
    await vi.advanceTimersByTimeAsync(10);
    expect(s.ctl.status).toBe('live');
    expect(s.tracks.length).toBe(2);
  });

  it('rotation is reported as a break; a box drawn in landscape is invalid in portrait', async () => {
    const s = setup();
    await s.ctl.start();
    await frames(s.ctl, 200, 60, 1920, 1080);
    await frames(s.ctl, 100, 60, 1080, 1920);
    expect(s.breaks).toContain('rotate');
    expect(roiMatchesOrientation('landscape', 1080, 1920)).toBe(false);
    expect(roiMatchesOrientation('landscape', 1920, 1080)).toBe(true);
    expect(roiMatchesOrientation(null, 1080, 1920)).toBe(true);
  });
});

describe('automatic optimisation (only what the camera supports)', () => {
  it('unstable 60 fps → 30 fps, remembered for next time', async () => {
    const s = setup();
    await s.ctl.start();
    await frames(s.ctl, 3200, 32); // asked 60, got ~32
    expect(s.tracks[0].applied).toContainEqual({ frameRate: { ideal: 30 } });
    expect(s.prefs().fpsCap).toBe(30);
    expect(shouldDropTo30(60, 58, 0.01)).toBe(false);
    expect(shouldDropTo30(60, 58, 0.2)).toBe(true);
    expect(shouldDropTo30(30, 25, 0)).toBe(false);
  });

  it('focus/exposure lock only when supported; Safari without capabilities → nothing applied', async () => {
    expect(pickLockConstraints(undefined)).toEqual([]);
    expect(pickLockConstraints({})).toEqual([]);
    expect(pickLockConstraints({ focusMode: ['continuous', 'manual'], exposureMode: ['continuous'] })).toEqual([{ focusMode: 'manual' }]);
    const s = setup({ prefs: { lock: true }, gum: async () => new FakeTrack({ width: 1920, height: 1080 }, 'Back Camera', {}) });
    await s.ctl.start();
    await frames(s.ctl, 2000);
    expect(s.tracks[0].applied).toEqual([]);
    expect(s.ctl.info.lock).toBe('unsupported');
  });

  it('a lock that freezes the video is undone and never tried again on this device', async () => {
    const s = setup({ prefs: { lock: true }, gum: async () => new FakeTrack({ width: 1920, height: 1080 }, 'Back Camera', { focusMode: ['manual'] }) });
    await s.ctl.start();
    await frames(s.ctl, 1600); // lock applied at 1.5 s
    expect(s.tracks[0].applied.length).toBe(1);
    await vi.advanceTimersByTimeAsync(3000); // no frames after locking
    expect(s.prefs().lockBroken).toBe(true);
    await frames(s.ctl, 100);
    expect(s.ctl.status).toBe('live');
    expect(s.tracks.length).toBe(2);
  });

  it('frame statistics: fps, dropped frames', () => {
    const st = new FrameStats();
    let t = 0;
    for (let i = 0; i < 120; i++) {
      t += i % 20 === 19 ? 50 : 16.7; // a gap of ~3 frames every 20 frames
      st.push(t);
    }
    expect(st.fps).toBeGreaterThan(40);
    expect(st.drops).toBeGreaterThan(5);
  });

  it('eye tracking follows a slow drift, ignores closed-eye frames', () => {
    const tr = new EyeTracker(10, 1.5, 0.15);
    // 40×30 box, 30×22 template: centred position is x=5, y=4. Eye drifted 3 px right.
    let shift = null;
    for (let i = 0; i < 10; i++) shift = tr.push({ x: 8, y: 4, score: 0.95 }, 40, 30, 30, 22, 0.8) ?? shift;
    expect(shift).not.toBeNull();
    expect(shift!.fx).toBeCloseTo(3 / 40, 5);
    expect(shift!.fy).toBe(0);
    const tr2 = new EyeTracker(10);
    for (let i = 0; i < 30; i++) expect(tr2.push({ x: 0, y: 0, score: 0.2 }, 40, 30, 30, 22, 0.8)).toBeNull();
  });

  it('quality diagnosis and continuity rules', () => {
    const base = { width: 1920, height: 1080, requestedFps: 60, measuredFps: 59, label: 'Back Camera', lock: 'locked' as const, drops: 0, repeats: 0, reconnects: 0, stall: null };
    expect(diagnoseCamera(base, 'live').grade).toBe('good');
    expect(diagnoseCamera({ ...base, measuredFps: 15 }, 'live').grade).toBe('bad');
    expect(diagnoseCamera(base, 'stalled').grade).toBe('bad');
    expect(continuityImpact(true, 'seed')).toBe('remeasure-seed');
    expect(continuityImpact(true, 'reident-intervals')).toBe('remeasure-reident');
    expect(continuityImpact(false, 'seed')).toBe('none');
  });
});
