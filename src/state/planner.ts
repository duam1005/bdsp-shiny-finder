import { useCallback } from 'react';
import { tsvOf, useStore, type AnchorInfo } from './store';
import { useCapture } from './capture';
import { callWorker } from '../lib/rpc';
import { cancelAlarms } from '../lib/alarm';
import { nowMs } from '../lib/time';
import type { Static8Result } from '../core/static8';
import { counterAt, planForTarget, pressToGeneration } from '../core/starterTimeline';
import { getStarter } from '../core/species';
import { recalcTiming, resetEffects, resetPatch, type ResetScope } from '../core/recovery';
import { shinyMark } from '../components/TargetPanel';

/** press #1 must be at least this far in the future when a plan is made */
export const LEAD_S = 30;

export type PlanOutcome = { ok: true; text: string } | { ok: false; text: string; needReident?: boolean };

/**
 * Target choice and timing, shared by step 3 and the countdown recovery buttons.
 * Every (re)calculation starts from the re-identified anchor and the CURRENT time — the game's RNG keeps
 * advancing while the app waits, so old press times are never reused.
 */
export function usePlanner() {
  const { session, settings, setSession, log } = useStore();
  const cap = useCapture();
  const cfg = settings.timeline;
  const starter = getStarter(settings.starterId);

  const makePlan = useCallback((t: Static8Result, a: AnchorInfo | null = session.anchor): PlanOutcome => {
    if (!a) return { ok: false, text: '다시 찾기 결과가 없습니다.', needReident: true };
    const res = planForTarget({ ...a.anchor }, { ...cfg, npc: a.npc }, t.advances, nowMs() + LEAD_S * 1000);
    if (!res.plan) {
      return {
        ok: false,
        text: res.reason === 'too-late'
          ? '이 목표는 너무 가까워서 시간이 부족합니다. 다른 목표를 고르세요.'
          : `이 목표는 정확히 맞출 수 없는 위치입니다. 가까운 가능 위치: ${res.nearest?.join(', ')}`,
      };
    }
    cancelAlarms();
    setSession({ target: t, plan: { plan: res.plan, press2Event: res.press2Event!, target: t.advances, createdAt: Date.now() } });
    log('plan', `타이밍 계산: 목표 ${t.advances}, 1차 A 난수 ${res.plan.c1}, 2차 A는 찌르꼬 ${res.press2Event}번째`, res.plan);
    return { ok: true, text: `목표 난수 ${t.advances} · 1차 A까지 ${Math.round((res.plan.press1Time - Date.now()) / 1000)}초` };
  }, [session.anchor, cfg, setSession, log]);

  /** Nearest shiny that can still be reached with at least LEAD_S seconds of lead. */
  const autoPick = useCallback(async (a: AnchorInfo | null = session.anchor): Promise<PlanOutcome> => {
    if (!session.seed || !a) return { ok: false, text: '시드와 다시 찾기 결과가 필요합니다.', needReident: !a };
    const cfgA = { ...cfg, npc: a.npc };
    const cur = counterAt(a.anchor, cfgA, nowMs());
    const rate = (a.npc + 1) / cfg.tickPeriod;
    const initial = cur + pressToGeneration(cfg) + Math.ceil(rate * (LEAD_S + 5));
    const list = await callWorker<Static8Result[]>({
      op: 'search', state: session.seed.state, starterId: starter.id, tsv: tsvOf(settings) ?? 0, initial, max: 400_000, filter: { shinyOnly: true }, limit: 60,
    });
    const t = list.find((r) => planForTarget({ ...a.anchor }, cfgA, r.advances, nowMs() + LEAD_S * 1000).plan);
    if (!t) return { ok: false, text: '가까운 범위에서 이로치를 찾지 못했습니다. 다시 찾기부터 다시 해 보세요.' };
    const r = makePlan(t, a);
    if (r.ok) log('target', `자동 목표: ${starter.nameKo} 난수 ${t.advances} ${shinyMark(t.shiny)}`, t);
    return r.ok ? { ok: true, text: `새 목표: ${starter.nameKo} 난수 ${t.advances} ${shinyMark(t.shiny)}` } : r;
  }, [session.seed, session.anchor, cfg, starter, settings, makePlan, log]);

  /** "타이밍 다시 계산": same target if still reachable from now, otherwise the next reachable shiny. */
  const recalc = useCallback(async (): Promise<PlanOutcome> => {
    cancelAlarms();
    const r = recalcTiming(session.anchor, cfg, session.target?.advances ?? null, nowMs(), LEAD_S * 1000);
    log('plan', `타이밍 다시 계산 요청 → ${r.kind}`, r);
    if (r.kind === 'need-reident') {
      if (session.plan) setSession({ plan: { ...session.plan, stoppedAt: Date.now() } });
      return { ok: false, text: `${r.reason}. 게임이 아직 1차 A 대사 창이면 3단계에서 다시 찾기를 하세요.`, needReident: true };
    }
    if (r.kind === 'same-target' && session.target) {
      setSession({ plan: { plan: r.plan, press2Event: r.press2Event, target: session.target.advances, createdAt: Date.now() } });
      return { ok: true, text: `같은 목표(난수 ${session.target.advances})로 다시 계산했습니다. 1차 A까지 ${Math.round((r.plan.press1Time - Date.now()) / 1000)}초.` };
    }
    const p = await autoPick();
    return p.ok ? { ok: true, text: `이전 목표는 이미 지났거나 너무 가까워서 ${p.text}` } : p;
  }, [session.anchor, session.target, session.plan, cfg, setSession, autoPick, log]);

  /** "타이머 중지": no alarms, no "지금 누르세요"; seed, anchor and target stay. */
  const stopTimer = useCallback(() => {
    cancelAlarms();
    if (session.plan && !session.plan.stoppedAt) setSession({ plan: { ...session.plan, stoppedAt: Date.now() } });
    log('plan', '타이머 중지');
  }, [session.plan, setSession, log]);

  const applyReset = useCallback((scope: ResetScope) => {
    const fx = resetEffects(scope);
    if (fx.cancelAlarms) cancelAlarms();
    if (fx.clearCapture && !cap.capture.running) cap.resetCapture();
    if (fx.clearCapture && cap.capture.running) {
      cap.stopCapture();
      cap.resetCapture();
    }
    if (fx.resetCamera) {
      if (cap.camStatus === 'off') cap.resetCameraSettings();
      else void cap.resetCamera();
    }
    setSession(resetPatch(scope, session));
    log('reset', `초기화: ${scope}`);
  }, [cap, session, setSession, log]);

  return { makePlan, autoPick, recalc, stopTimer, applyReset };
}
