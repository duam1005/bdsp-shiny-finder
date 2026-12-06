import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react';
import type { State } from '../core/xorshift';
import type { ObservedBlink } from '../core/robust';
import type { Static8Result } from '../core/static8';
import { PROJECT_XS_STARTER, type StarterPlan, type StarterTimelineConfig, type TrackAnchor } from '../core/starterTimeline';
import { DEFAULT_DETECTOR } from '../vision/blinkDetector';
import type { Roi } from '../vision/camera';
import { kvGet, kvSet, logAdd } from '../lib/db';

export interface Settings {
  roi: Roi | null;
  template: { w: number; h: number; data: number[] } | null;
  threshold: number;
  /** TV + camera pipeline latency subtracted from every observed blink time */
  cameraLatencyMs: number;
  /** alerts fire this much earlier than the computed press time (your reaction/controller lag) */
  inputLeadMs: number;
  timeline: StarterTimelineConfig;
  starterId: string;
  tid: string;
  sid: string;
  sound: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  roi: null,
  template: null,
  threshold: DEFAULT_DETECTOR.threshold,
  cameraLatencyMs: 80,
  inputLeadMs: 0,
  timeline: PROJECT_XS_STARTER,
  starterId: 'turtwig',
  tid: '',
  sid: '',
  sound: true,
};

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
}

export interface Session {
  seed: SeedInfo | null;
  anchor: AnchorInfo | null;
  target: Static8Result | null;
  plan: PlanInfo | null;
  calibrations: { time: number; target: number; hit: number; offset: number }[];
}

const EMPTY_SESSION: Session = { seed: null, anchor: null, target: null, plan: null, calibrations: [] };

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
      return { ...s, session: EMPTY_SESSION };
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
          settings: { ...DEFAULT_SETTINGS, ...(settings ?? {}), timeline: { ...PROJECT_XS_STARTER, ...(settings?.timeline ?? {}) } },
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
