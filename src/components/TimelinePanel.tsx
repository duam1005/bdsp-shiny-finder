import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../state/store';
import { useCapture } from '../state/capture';
import { CaptureControls } from './CaptureControls';
import { callWorker } from '../lib/rpc';
import type { ReidentResult } from '../core/recover';
import { counterAt, planForTarget, pressToGeneration, type PlanSearch } from '../core/starterTimeline';
import { fmtCountdown, epochToPerf, nowMs } from '../lib/time';
import { useNow } from '../lib/useNow';
import { audioReady, scheduleCountdown, unlockAudio } from '../lib/audio';
import { getStarter } from '../core/species';
import { useWakeLock } from '../lib/wakeLock';

type ReidentMode = 'intervals' | 'blinks';
const GOALS: Record<ReidentMode, number> = { intervals: 8, blinks: 20 };

export function TimelinePanel() {
  const { session, settings, setSession, log } = useStore();
  const cap = useCapture();
  const [mode, setMode] = useState<ReidentMode>('intervals');
  const [searchMax, setSearchMax] = useState(1_000_000);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [planMsg, setPlanMsg] = useState<PlanSearch | null>(null);
  const [armed, setArmed] = useState(false);
  const cancelRef = useRef<(() => void)[]>([]);
  const cfg = settings.timeline;
  const { seed, anchor, target, plan } = session;
  const purpose = `reident-${mode}`;
  const blinks = cap.capture.purpose === purpose ? cap.capture.blinks : [];
  const now = useNow(true, 16);
  const starter = getStarter(settings.starterId);

  const reidentify = async () => {
    if (!seed) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await callWorker<ReidentResult | null>({
        op: 'reident', mode, base: seed.state, blinks: blinks.map((b) => b.type), intervals: blinks.map((b) => b.interval),
        npc: cfg.npc, searchMin: 0, searchMax,
      });
      log('reident', r ? `재식별 성공: 난수 ${r.advance}, 후보 ${r.matches}개` : '재식별 실패', { mode, r, blinks });
      if (!r) {
        setMsg(`시드부터 ${searchMax.toLocaleString()} 난수 안에서 일치하는 위치가 없습니다. 오검출을 지우거나 다시 측정하세요. 시드가 틀렸을 수도 있습니다.`);
        return;
      }
      const last = blinks[blinks.length - 1];
      setSession({
        anchor: { anchor: { state: r.state, counter: r.advance, tickTime0: last.time }, npc: cfg.npc, source: 'lake', matches: r.matches, time: Date.now() },
        plan: null,
      });
      setMsg(r.matches > 1
        ? `주의: 일치 후보가 ${r.matches}개입니다 (첫 번째 사용). 깜빡임을 더 측정해 다시 재식별하세요.`
        : `성공: 현재 위치 난수 ${r.advance} (일치 후보 1개)`);
    } finally {
      setBusy(false);
    }
  };

  const makePlan = () => {
    if (!anchor || !target) return;
    const res = planForTarget({ ...anchor.anchor }, { ...cfg, npc: anchor.npc }, target.advances, nowMs() + 15_000);
    setPlanMsg(res);
    if (res.plan) {
      setSession({ plan: { plan: res.plan, press2Event: res.press2Event!, target: target.advances, createdAt: Date.now() } });
      log('plan', `타임라인: 1차 A 난수 ${res.plan.c1}, 2차 A는 찌르꼬 ${res.press2Event}번째 깜빡임`, res.plan);
    }
  };

  // schedule beeps for both presses
  const arm = () => {
    unlockAudio();
    cancelRef.current.forEach((c) => c());
    cancelRef.current = [];
    if (plan && settings.sound) {
      const lead = settings.inputLeadMs;
      cancelRef.current.push(scheduleCountdown(epochToPerf(plan.plan.press1Time - lead)));
      cancelRef.current.push(scheduleCountdown(epochToPerf(plan.plan.press2Time - lead)));
    }
    setArmed(true);
  };
  useEffect(() => () => cancelRef.current.forEach((c) => c()), []);
  useEffect(() => {
    setArmed(false);
    cancelRef.current.forEach((c) => c());
    cancelRef.current = [];
  }, [plan]);

  const live = useMemo(() => {
    if (!plan) return null;
    const lead = settings.inputLeadMs;
    const p1 = plan.plan.press1Time - lead;
    const p2 = plan.plan.press2Time - lead;
    let phase: 'before1' | 'between' | 'done';
    if (now < p1) phase = 'before1';
    else if (now < p2 + 1500) phase = 'between';
    else phase = 'done';
    const eventsDone = plan.plan.events.filter((e) => e.time <= now).length;
    return { p1, p2, phase, eventsDone };
  }, [plan, now, settings.inputLeadMs]);

  useWakeLock(!!live && live.phase !== 'done');
  const flash = live && ((live.phase === 'before1' && live.p1 - now < 400) || (live.phase === 'between' && Math.abs(live.p2 - now) < 400 && now <= live.p2 + 300));
  const current = anchor ? counterAt(anchor.anchor, { ...cfg, npc: anchor.npc }, now) : null;

  return (
    <section>
      <h2>3단계 · 마음호수 재식별 → 타임라인</h2>
      <p>
        라이벌(용식)과 마음호수에 도착해 대화가 이어지는 장면에서 <b>용식의 눈</b>을 관측합니다(Project_Xs starter.py는 용식의 눈 이미지를 사용).
        Project_Xs 기준으로 다음 대사는 영문판 “I heard them say professor…”이며, 이 대사를 넘기는 입력이 <b>1차 A</b>,
        찌르꼬가 나타난 뒤(“What's going on?!”) 입력이 <b>2차 A</b>입니다. 이 구간에서는 주인공·용식이 매 틱(약 1.018초)마다
        깜빡임 난수를 1개씩, 합계 {cfg.npc + 1}개 소비합니다 (config_starter: npc=1). 정확한 장면은 실기에서 확인하세요.
      </p>
      {!seed && <p className="warn-text">먼저 1단계에서 시드를 찾으세요.</p>}
      <div className="seg" role="radiogroup" aria-label="재식별 방식">
        <button className={mode === 'intervals' ? 'on' : ''} disabled={cap.capture.running} onClick={() => setMode('intervals')}>간격 방식 (8회)</button>
        <button className={mode === 'blinks' ? 'on' : ''} disabled={cap.capture.running} onClick={() => setMode('blinks')}>유형 방식 (20회)</button>
      </div>
      <p className="muted">
        {mode === 'intervals'
          ? '깜빡임 사이 간격으로 찾습니다(Project_Xs reidentifyByIntervals). 빠르지만 간격 오검출에 민감합니다.'
          : '한 번/두 번 깜빡임 유형으로 찾습니다(Project_Xs reidentifyByBlinks). 느리지만 시간 오차에 강합니다.'}
      </p>
      <CaptureControls purpose={purpose} goal={GOALS[mode]} label="재식별 측정" />
      <label className="field">
        탐색 범위 (시드부터 난수 수)
        <input type="number" inputMode="numeric" value={searchMax} onChange={(e) => setSearchMax(Math.max(10000, Math.min(5_000_000, Number(e.target.value) || 0)))} />
      </label>
      <button className="big primary" disabled={!seed || busy || cap.capture.running || blinks.length < (mode === 'intervals' ? 6 : 16)} onClick={() => void reidentify()}>
        {busy ? '탐색 중…' : '재식별'}
      </button>
      {msg && <p className={msg.startsWith('성공') ? 'ok-text' : 'error'}>{msg}</p>}

      <h3>타임라인 계산</h3>
      {!target && <p className="warn-text">2단계에서 목표 난수를 선택하세요.</p>}
      {anchor && anchor.source !== 'lake' && <p className="warn-text">스타팅 타임라인은 마음호수 재식별(용식 포함 npc=1) 후에만 계산할 수 있습니다.</p>}
      <button className="big primary" disabled={!anchor || anchor.source !== 'lake' || !target} onClick={makePlan}>
        목표 {target?.advances ?? ''}에 맞춰 계산
      </button>
      {planMsg && !planMsg.plan && (
        <p className="error">
          {planMsg.reason === 'too-late' ? '목표까지 시간이 부족합니다 (최소 15초 여유 필요). ' : '이 목표 난수는 현재 틱 주기로 정확히 맞출 수 없습니다. '}
          가까운 도달 가능 난수: {planMsg.nearest?.join(', ')} — 2단계에서 다른 목표를 고르세요.
        </p>
      )}

      {plan && live && (
        <div className={`timeline card ${flash ? 'flash' : ''}`}>
          <div className="tl-now">현재 난수 <b className="mono">{current}</b> · 1차 A 시점 난수 <b className="mono">{plan.plan.c1}</b></div>
          {live.phase === 'before1' && (
            <>
              <div className="tl-label">1차 A 입력까지 <span className="muted">(“I heard them say professor…” 대사 넘기기)</span></div>
              <div className="countdown mono">{fmtCountdown(live.p1 - now)}</div>
              <div className="muted">남은 난수 {plan.plan.c1 - (current ?? 0)}</div>
            </>
          )}
          {live.phase === 'between' && (
            <>
              <div className="tl-label">2차 A 입력까지 <span className="muted">(찌르꼬 {plan.press2Event}번째 깜빡임 · 현재 {Math.min(live.eventsDone, plan.press2Event)}번째)</span></div>
              <div className="countdown mono">{fmtCountdown(live.p2 - now)}</div>
            </>
          )}
          {live.phase === 'done' && (
            <div className="tl-label ok-text">입력 완료 — 획득한 {starter.nameKo}를 ‘결과’ 탭에 입력해 오차를 확인하세요.</div>
          )}
          <div className="row">
            <button className={`big ${armed ? '' : 'primary'}`} onClick={arm}>
              {armed ? (audioReady() ? '알림 예약됨 ✓' : '알림 예약됨 (소리 꺼짐)') : '소리 알림 켜기'}
            </button>
          </div>
          <p className="muted">
            알림: 3·2·1 짧은 삐 소리 후 <b>긴 소리에 맞춰 A</b>. 화면도 입력 순간 깜빡입니다. 무음 모드에서는 소리가 나지 않을 수 있습니다.
          </p>
          <details>
            <summary>세부 계산 (Project_Xs 방식)</summary>
            <ul className="mono small">
              <li>1차 A: 난수 {plan.plan.c1} (+1 소비, 지연 {cfg.advanceDelay1})</li>
              {plan.plan.events.map((e) => (
                <li key={e.index} className={e.isPress2 ? 'sel' : ''}>
                  찌르꼬 #{e.index} {fmtCountdown(e.time - plan.plan.press1Time)}s 후 → 난수 {e.counter}{e.isPress2 ? ` ← 2차 A (+${cfg.advanceDelay2})` : ''}
                </li>
              ))}
              <li>생성 예상 난수 = {plan.plan.c1} + {cfg.advanceDelay1} + {plan.press2Event} + {cfg.advanceDelay2} = {plan.plan.targetCounter}</li>
            </ul>
          </details>
        </div>
      )}
      <details>
        <summary>지연값 설정 (기본값: Project_Xs config_starter.json — 실기 검증은 직접 하세요)</summary>
        <TimelineSettings />
        <p className="muted small">1차 A부터 생성까지 고정 소비: {pressToGeneration(cfg)} (2차 A를 12번째 찌르꼬에 누르면 +1)</p>
      </details>
    </section>
  );
}

function TimelineSettings() {
  const { settings, setSettings } = useStore();
  const cfg = settings.timeline;
  const num = (key: keyof typeof cfg, label: string, step = 1) => (
    <label className="field" key={key}>
      {label}
      <input type="number" step={step} inputMode="decimal" value={cfg[key]}
        onChange={(e) => setSettings({ timeline: { ...cfg, [key]: Number(e.target.value) } })} />
    </label>
  );
  return (
    <div>
      {num('advanceDelay1', '1차 A 후 지연 (advance_delay)')}
      {num('advanceDelay2', '2차 A 지연 (advance_delay_2)')}
      {num('press2Event', '2차 A를 누를 찌르꼬 깜빡임 번째 (Project_Xs: 11)')}
      {num('npc', '재식별 시 함께 깜빡이는 NPC 수 (용식=1)')}
      {num('pokemonNpc', '1차 A 후 깜빡이는 포켓몬 수 (찌르꼬 2마리)')}
      {num('tickPeriod', '깜빡임 틱 주기 (초)', 0.001)}
      {num('whiteDelay', '1차 A 후 화면 대기 (초)', 0.01)}
      <label className="field">
        입력 선행 보정 (ms) — 알림을 이만큼 빨리 울림
        <input type="number" inputMode="numeric" value={settings.inputLeadMs} onChange={(e) => setSettings({ inputLeadMs: Number(e.target.value) || 0 })} />
      </label>
      <label className="check">
        <input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} /> 소리 알림
      </label>
    </div>
  );
}
