import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { State } from '../core/xorshift';
import type { ObservedBlink } from '../core/robust';
import type { Static8Result } from '../core/static8';
import { PROJECT_XS_STARTER, type StarterPlan, type StarterTimelineConfig, type TrackAnchor } from '../core/starterTimeline';
import { DEFAULT_DETECTOR } from '../vision/blinkDetector';
import type { Roi } from '../vision/camera';
import { DEFAULT_CAMERA_PREFS, type CameraPrefs, type Orientation } from '../vision/cameraController';
import type { SourceKind } from '../vision/sources';
import { kvGet, kvSet, logAdd } from '../lib/db';

export type Scene = 'room' | 'lake';
export type AppMode = 'beginner' | 'advanced';

/** Eye box + reference image + threshold, kept separately for each scene so a retry does not
 *  require drawing the box again (room = player's eye, lake = rival's eye). */
export interface EyeProfile {
  roi: Roi | null;
  template: { w: number; h: number; data: number[] } | null;
  threshold: number;
  /** video orientation the box was drawn in (the box is in normalized video coordinates) */
  orient?: Orientation | null;
}

export interface Settings {
  mode: AppMode;
  onboardingDone: boolean;
  /** step-1 checklist answers */
  prep: Record<string, boolean>;
  eyes: Record<Scene, EyeProfile>;
  /** flash the countdown screen at each press */
  flash: boolean;
  /** TV + camera pipeline latency subtracted from every observed blink time */
  cameraLatencyMs: number;
  /** alerts fire this much earlier than the computed press time (your reaction/controller lag) */
  inputLeadMs: number;
  timeline: StarterTimelineConfig;
  starterId: string;
  tid: string;
  sid: string;
  sound: boolean;
  camera: CameraPrefs;
  /**
   * Video delay (TV → phone → virtual camera → PC) per input source, used instead of cameraLatencyMs while that
   * source is in use. Camo over USB, Iriun over Wi-Fi and OBS add very different delays to the same TV.
   */
  videoDelayMs: Partial<Record<SourceKind, number>>;
  /** PC: wider page so the camera preview can be large */
  wideLayout: boolean;
}

const EMPTY_EYE: EyeProfile = { roi: null, template: null, threshold: DEFAULT_DETECTOR.threshold };

export const DEFAULT_SETTINGS: Settings = {
  mode: 'beginner',
  onboardingDone: false,
  prep: {},
  eyes: { room: EMPTY_EYE, lake: EMPTY_EYE },
  flash: true,
  cameraLatencyMs: 80,
  inputLeadMs: 0,
  timeline: PROJECT_XS_STARTER,
  starterId: 'turtwig',
  tid: '',
  sid: '',
  sound: true,
  camera: DEFAULT_CAMERA_PREFS,
  videoDelayMs: {},
  wideLayout: false,
};

/** Delay subtracted from observed blink times for this input source (per-source value, else the general one). */
export function latencyFor(s: Pick<Settings, 'cameraLatencyMs' | 'videoDelayMs'>, source: SourceKind | null | undefined): number {
  const v = source ? s.videoDelayMs?.[source] : undefined;
  return typeof v === 'number' && isFinite(v) ? v : s.cameraLatencyMs;
}

export interface SeedInfo {
  state: State; // counter 0
  source: 'camera' | 'manual-tap' | 'typed';
  time: number; // epoch ms
  validatedBlinks: number;
  correction: string | null;
  blinks?: ObservedBlink[];
}

export interface AnchorInfo {
  anchor: TrackAnchor; // tickTime0 in epoch ms
  npc: number;
  source: 'home' | 'lake';
  matches?: number;
  time: number;
}

export interface PlanInfo {
  plan: StarterPlan; // times in epoch ms
  press2Event: number;
  target: number;
  createdAt: number;
  /** the user stopped the timer: no alarms, no "지금 누르세요" — recalculate to continue */
  stoppedAt?: number;
}

export interface Session {
  seed: SeedInfo | null;
  anchor: AnchorInfo | null;
  target: Static8Result | null;
  plan: PlanInfo | null;
  calibrations: { time: number; target: number; hit: number; offset: number }[];
  outcomes: Outcome[];
}

/** What the player reported after an attempt (step 5). offset = actual − target, null if not found. */
export interface Outcome {
  time: number;
  target: number | null;
  starterId: string;
  shiny: boolean | null;
  nature: number | null;
  offset: number | null;
  exported: boolean;
}

const EMPTY_SESSION: Session = { seed: null, anchor: null, target: null, plan: null, calibrations: [], outcomes: [] };

/** Recommended starting point for beginners (Project_Xs starter delays, alerts on). */
export const BEGINNER_PRESET: Partial<Settings> = {
  starterId: 'turtwig',
  sound: true,
  flash: true,
  inputLeadMs: 0,
  cameraLatencyMs: 80,
  timeline: PROJECT_XS_STARTER,
};

/** Older versions stored a single eye box at the top level — move it to the room profile. */
function migrate(raw: Partial<Settings> & { roi?: Roi | null; template?: EyeProfile['template']; threshold?: number }): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, ...raw, timeline: { ...PROJECT_XS_STARTER, ...(raw.timeline ?? {}) }, camera: { ...DEFAULT_CAMERA_PREFS, ...(raw.camera ?? {}) }, videoDelayMs: { ...(raw.videoDelayMs ?? {}) } };
  s.eyes = { room: { ...EMPTY_EYE, ...(raw.eyes?.room ?? {}) }, lake: { ...EMPTY_EYE, ...(raw.eyes?.lake ?? {}) } };
  if (!raw.eyes && (raw.roi || raw.template)) {
    s.eyes.room = { roi: raw.roi ?? null, template: raw.template ?? null, threshold: raw.threshold ?? EMPTY_EYE.threshold };
    s.onboardingDone = true; // existing user
  }
  delete (s as { roi?: unknown }).roi;
  delete (s as { template?: unknown }).template;
  delete (s as { threshold?: unknown }).threshold;
  return s;
}

interface Store {
  settings: Settings;
  session: Session;
  loaded: boolean;
}

type Action =
  | { type: 'load'; settings: Settings; session: Session }
  | { type: 'settings'; patch: Partial<Settings> }
  | { type: 'session'; patch: Partial<Session> }
  | { type: 'resetSession' };

function reducer(s: Store, a: Action): Store {
  switch (a.type) {
    case 'load':
      return { settings: a.settings, session: a.session, loaded: true };
    case 'settings':
      return { ...s, settings: { ...s.settings, ...a.patch } };
    case 'session':
      return { ...s, session: { ...s.session, ...a.patch } };
    case 'resetSession':
      // keep the result history and calibration log across attempts
      return { ...s, session: { ...EMPTY_SESSION, calibrations: s.session.calibrations, outcomes: s.session.outcomes } };
  }
}

interface Ctx extends Store {
  setSettings: (p: Partial<Settings>) => void;
  setSession: (p: Partial<Session>) => void;
  resetSession: () => void;
  log: (kind: string, message: string, data?: unknown) => void;
}

const StoreCtx = createContext<Ctx | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [st, dispatch] = useReducer(reducer, { settings: DEFAULT_SETTINGS, session: EMPTY_SESSION, loaded: false });
  const first = useRef(true);
  useEffect(() => {
    Promise.all([kvGet<Settings>('settings'), kvGet<Session>('session')])
      .then(([settings, session]) =>
        dispatch({
          type: 'load',
          settings: migrate(settings ?? {}),
          session: { ...EMPTY_SESSION, ...(session ?? {}) },
        }),
      )
      .catch(() => dispatch({ type: 'load', settings: DEFAULT_SETTINGS, session: EMPTY_SESSION }));
  }, []);
  useEffect(() => {
    if (!st.loaded) return;
    if (first.current) {
      first.current = false;
      return;
    }
    void kvSet('settings', st.settings).catch(() => {});
    void kvSet('session', st.session).catch(() => {});
  }, [st]);
  const setSettings = useCallback((patch: Partial<Settings>) => dispatch({ type: 'settings', patch }), []);
  const setSession = useCallback((patch: Partial<Session>) => dispatch({ type: 'session', patch }), []);
  const resetSession = useCallback(() => dispatch({ type: 'resetSession' }), []);
  const log = useCallback((kind: string, message: string, data?: unknown) => {
    void logAdd({ time: Date.now(), kind, message, data }).catch(() => {});
  }, []);
  const value = useMemo(() => ({ ...st, setSettings, setSession, resetSession, log }), [st, setSettings, setSession, resetSession, log]);
  return <StoreCtx.Provider value={value}>{children}</StoreCtx.Provider>;
}

export function useStore(): Ctx {
  const c = useContext(StoreCtx);
  if (!c) throw new Error('StoreProvider missing');
  return c;
}

export function tsvOf(s: Settings): number | null {
  const t = parseInt(s.tid, 10);
  const d = parseInt(s.sid, 10);
  if (!(t >= 0 && t <= 65535 && d >= 0 && d <= 65535)) return null;
  return (t ^ d) & 0xffff;
}
