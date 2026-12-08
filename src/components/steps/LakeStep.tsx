import { useEffect, useRef, useState } from 'react';
import { tsvOf, useStore } from '../../state/store';
import { useCapture } from '../../state/capture';
import { useNav } from '../../state/nav';
import { CaptureControls } from '../CaptureControls';
import { EyeSetup } from '../EyeSetup';
import { TimingScene } from '../TimingScene';
import { TargetPanel, shinyMark } from '../TargetPanel';
import { callWorker } from '../../lib/rpc';
import type { ReidentResult } from '../../core/recover';
import type { Static8Result } from '../../core/static8';
import { NATURES_KO } from '../../core/static8';
import { counterAt, planForTarget, pressToGeneration } from '../../core/starterTimeline';
import { fmtDuration, nowMs } from '../../lib/time';
import { armAlarms } from '../../lib/alarm';
import { getStarter } from '../../core/species';
import { cleanSegmentStart } from '../../vision/blinkDetector';
import { ActionBox, Fold, NextButton } from '../ui';

type ReidentMode = 'intervals' | 'blinks';
const GOALS: Record<ReidentMode, number> = { intervals: 8, blinks: 20 };
const MINS: Record<ReidentMode, number> = { intervals: 6, blinks: 16 };
/** press #1 must be at least this far in the future when the plan is made */
const LEAD_S = 30;

export function LakeGuide() {
  const cap = useCapture();
  const { session } = useStore();
  const { seed, anchor, plan } = session;
  const found = anchor?.source === 'lake';
  const single = found && (anchor.matches ?? 1) === 1;
  const c = cap.capture;
  const measuring = c.running && c.purpose.startsWith('reident');
  const n = c.purpose.startsWith('reident') ? c.blinks.length : 0;
  let now: string;
  if (!seed) now = '먼저 2단계에서 시드를 찾으세요.';
  else if (plan && single) now = '타이밍 계산 완료! ‘카운트다운 시작’을 누르세요.';
  else if (found && !single) now = '후보가 여러 개입니다. 깜빡임을 다시 측정해 다시 찾기를 하세요.';
  else if (found) now = '목표를 고르고 타이밍을 계산하세요.';
  else if (!cap.eye.template) now = '마음호수 대화 장면에서 멈춘 뒤, 카메라 네모를 용식의 눈에 맞추고 기준 이미지를 저장하세요.';
  else if (measuring) now = '대사 창을 그대로 두고 기다리세요 (1~3분).';
  else now = '‘다시 찾기 측정 시작’을 누르세요.';
  return (
    <>
    <ActionBox
      tone={plan && single ? 'ok' : found && !single ? 'warn' : 'progress'}
      doNow={[{ text: now }]}
      dont={[
        { text: '1차 A를 누를 대사 창에서 대사를 더 넘기지 마세요.' },
        { text: '네모를 주인공 눈에 두지 마세요 — 이 단계는 용식의 눈입니다.' },
        { text: '아이폰이 흔들리면 안 됩니다.' },
      ]}
      success={[
        { text: `용식 깜빡임 기록 (${n}번)`, done: found || n >= 6 },
        { text: '다시 찾기 성공 · 후보 1개', done: single },
        { text: '목표와 A 버튼 타이밍 계산 완료', done: !!plan && single },
      ]}
    />
      <div className="card scene-card">
        <b>📍 장면: 마음호수 — 용식과 대화 중</b>
        <ol>
          <li>시드를 찾았으면 평소처럼 게임을 진행해 용식과 함께 마음호수로 갑니다. 이동하는 동안에는 시간 제한이 없습니다.</li>
          <li>호수에서 대화가 이어지는 장면에서, <b>다음 대사가 “I heard them say professor…”(원본 도구의 영문판 표기)인 대사 창</b>에서 멈춥니다. A를 누르지 말고 기다리세요.</li>
          <li>카메라 네모를 <b>용식의 눈</b>에 맞추고 기준 이미지를 저장한 뒤 측정합니다.</li>
        </ol>
        <p className="muted small">한국어판에서 정확히 어느 대사인지는 아직 실제 스위치로 확인하지 못했습니다. 영문판 대사 순서를 기준으로 안내합니다.</p>
      </div>
    </>
  );
}

export function LakeStep() {
  const { session, settings, setSession, log } = useStore();
  const cap = useCapture();
  const { go } = useNav();
  const adv = settings.mode === 'advanced';
  const [mode, setMode] = useState<ReidentMode>('intervals');
  const [searchMax, setSearchMax] = useState(1_000_000);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [planErr, setPlanErr] = useState<string | null>(null);
  const cfg = settings.timeline;
  const { seed, anchor, target, plan } = session;
  const purpose = `reident-${mode}`;
  const c = cap.capture;
  const blinks = c.purpose === purpose ? c.blinks : [];
  const starter = getStarter(settings.starterId);
  const autoDone = useRef<number | null>(null);
  const found = anchor?.source === 'lake';

  useEffect(() => cap.setScene('lake'), [cap.setScene]);

  const makePlan = (t: Static8Result, a = anchor): boolean => {
    if (!a) return false;
    const res = planForTarget({ ...a.anchor }, { ...cfg, npc: a.npc }, t.advances, nowMs() + LEAD_S * 1000);
    if (!res.plan) {
      setPlanErr(res.reason === 'too-late'
        ? '이 목표는 너무 가까워서 시간이 부족합니다. 다른 목표를 고르세요.'
        : `이 목표는 정확히 맞출 수 없는 위치입니다. 가까운 가능 위치: ${res.nearest?.join(', ')}`);
      return false;
    }
    setPlanErr(null);
    setSession({ target: t, plan: { plan: res.plan, press2Event: res.press2Event!, target: t.advances, createdAt: Date.now() } });
    log('plan', `타이밍 계산: 목표 ${t.advances}, 1차 A 난수 ${res.plan.c1}, 2차 A는 찌르꼬 ${res.press2Event}번째`, res.plan);
    return true;
  };

  /** Nearest shiny that can still be reached with at least LEAD_S seconds of lead. */
  const autoPick = async (a = anchor) => {
    if (!seed || !a) return;
    setBusy('가장 가까운 이로치를 찾는 중…');
    try {
      const cfgA = { ...cfg, npc: a.npc };
      const cur = counterAt(a.anchor, cfgA, nowMs());
      const rate = (a.npc + 1) / cfg.tickPeriod;
      const initial = cur + pressToGeneration(cfg) + Math.ceil(rate * (LEAD_S + 5));
      const list = await callWorker<Static8Result[]>({
        op: 'search', state: seed.state, starterId: starter.id, tsv: tsvOf(settings) ?? 0, initial, max: 400_000, filter: { shinyOnly: true }, limit: 60,
      });
      const t = list.find((r) => planForTarget({ ...a.anchor }, cfgA, r.advances, nowMs() + LEAD_S * 1000).plan);
      if (!t) {
        setPlanErr('가까운 범위에서 이로치를 찾지 못했습니다. 다시 찾기부터 다시 해 보세요.');
        return;
      }
      makePlan(t, a);
      log('target', `자동 목표: ${starter.nameKo} 난수 ${t.advances} ${shinyMark(t.shiny)}`, t);
    } finally {
      setBusy(null);
    }
  };

  const reidentify = async () => {
    if (!seed) return;
    setBusy('지금 위치를 찾는 중…');
    setMsg(null);
    try {
      const find = (list: typeof blinks) => callWorker<ReidentResult | null>({
        op: 'reident', mode, base: seed.state, blinks: list.map((b) => b.type), intervals: list.map((b) => b.interval),
        npc: cfg.npc, searchMin: 0, searchMax,
      });
      let used = blinks.slice();
      let r = await find(used);
      // an idle motion may have hidden one of the rival's blinks: retry with the part after it
      const seg = cleanSegmentStart(used);
      if ((!r || r.matches > 1) && seg > 0 && used.length - seg >= MINS[mode]) {
        const r2 = await find(used.slice(seg));
        if (r2 && r2.matches === 1) {
          r = r2;
          used = used.slice(seg);
        }
      }
      log('reident', r ? `다시 찾기 성공: 난수 ${r.advance}, 후보 ${r.matches}개` : '다시 찾기 실패', { mode, r, blinks });
      if (!r) {
        setMsg({ ok: false, text: '일치하는 위치를 찾지 못했습니다. 깜빡임이 잘못 잡혔거나 시드가 틀렸을 수 있습니다. 한 번 더 측정해 보고, 그래도 안 되면 2단계부터 다시 하세요.' });
        return;
      }
      const last = used[used.length - 1];
      const a = { anchor: { state: r.state, counter: r.advance, tickTime0: last.time }, npc: cfg.npc, source: 'lake' as const, matches: r.matches, time: Date.now() };
      setSession({ anchor: a, plan: null });
      if (r.matches > 1) {
        setMsg({ ok: false, text: `후보가 ${r.matches}개라 위치가 확실하지 않습니다. ‘처음부터 다시’ 측정해 다시 찾으세요.` });
        return;
      }
      setMsg({ ok: true, text: `지금 위치를 찾았습니다 (난수 ${r.advance}, 후보 1개).` });
      // beginners: choose the nearest shiny automatically; advanced: keep a chosen target if still reachable
      if (!adv) await autoPick(a);
      else if (target) makePlan(target, a);
    } finally {
      setBusy(null);
    }
  };

  useEffect(() => {
    const fromThis = anchor?.source === 'lake' && anchor.time >= c.startedAt;
    if (c.purpose === purpose && !c.running && blinks.length >= GOALS[mode] && autoDone.current !== c.startedAt && !busy && !fromThis) {
      autoDone.current = c.startedAt;
      void reidentify();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.running, c.purpose, blinks.length, c.startedAt]);

  const startCountdown = () => {
    if (plan) armAlarms(plan.createdAt, settings.sound ? [plan.plan.press1Time - settings.inputLeadMs, plan.plan.press2Time - settings.inputLeadMs] : []);
    go('countdown');
  };

  const rate = anchor ? (anchor.npc + 1) / cfg.tickPeriod : 2 / cfg.tickPeriod;
  return (
    <section>
      {!seed && <div className="alert warn"><b>⚠️ 시드가 없습니다</b><span>2단계에서 시드를 먼저 찾으세요.</span></div>}
      <TimingScene scene="measure" />
      <EyeSetup who="용식" />
      {adv && (
        <div className="seg" role="radiogroup" aria-label="다시 찾기 방식">
          <button className={mode === 'intervals' ? 'on' : ''} disabled={c.running} onClick={() => setMode('intervals')}>간격 방식 (8번)</button>
          <button className={mode === 'blinks' ? 'on' : ''} disabled={c.running} onClick={() => setMode('blinks')}>한 번/두 번 방식 (20번)</button>
        </div>
      )}
      <CaptureControls purpose={purpose} goal={GOALS[mode]} label="다시 찾기 측정" minimum={MINS[mode]} />
      {!busy && !c.running && blinks.length >= MINS[mode] && (
        <button className="big wide-btn" disabled={!seed} onClick={() => void reidentify()}>다시 찾기</button>
      )}
      {busy && <p className="info-box">{busy}</p>}
      {msg && <div className={`alert ${msg.ok ? 'ok' : 'bad'}`}><b>{msg.ok ? '✅' : '⛔'} {msg.text}</b></div>}

      {found && (anchor.matches ?? 1) === 1 && (
        <div className="card">
          <h3>🎯 목표</h3>
          {target && plan ? (
            <>
              <p className="target-line">
                <b>{starter.nameKo}</b> · {shinyMark(target.shiny) || '이로치 아님'} · {NATURES_KO[target.nature]} · 난수 <span className="mono">{target.advances}</span>
              </p>
              <p>1차 A까지 약 <b>{fmtDuration((plan.plan.press1Time - nowMs()) / 1000)}</b> 남았습니다. 카운트다운 화면에서 알림을 기다리세요.</p>
            </>
          ) : (
            <p className="muted">{adv ? '아래에서 목표를 고르거나 ‘가장 가까운 이로치 자동 선택’을 누르세요.' : '목표를 고르는 중입니다…'}</p>
          )}
          {planErr && <p className="error">{planErr}</p>}
          {!busy && (
            <button className="big" onClick={() => void autoPick()}>{target ? '가장 가까운 이로치로 다시 고르기' : '가장 가까운 이로치 자동 선택'}</button>
          )}
          {plan && (
            <NextButton onClick={startCountdown}>카운트다운 시작 (알림 켜기) →</NextButton>
          )}
        </div>
      )}

      {adv && seed && (
        <Fold title="고급: 목표 직접 고르기 (성격·개체값·성별 조건)">
          <TargetPanel embedded />
          <button className="big primary" disabled={!target || !found} onClick={() => target && makePlan(target)}>선택한 목표로 타이밍 계산</button>
          {!found && <p className="muted small">타이밍 계산은 다시 찾기가 끝난 뒤에 할 수 있습니다.</p>}
          <p className="muted small">예상 대기시간은 호수 기준 초당 약 {rate.toFixed(2)}개 난수로 계산합니다.</p>
        </Fold>
      )}
      {adv && (
        <Fold title="고급: 다시 찾기 탐색 범위">
          <label className="field">
            시드부터 난수 수
            <input type="number" inputMode="numeric" value={searchMax} onChange={(e) => setSearchMax(Math.max(10000, Math.min(5_000_000, Number(e.target.value) || 0)))} />
          </label>
        </Fold>
      )}
    </section>
  );
}
