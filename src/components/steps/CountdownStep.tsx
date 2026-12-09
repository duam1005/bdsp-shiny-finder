import { useMemo, useState } from 'react';
import { useStore } from '../../state/store';
import { useNav } from '../../state/nav';
import { usePlanner } from '../../state/planner';
import { counterAt } from '../../core/starterTimeline';
import { syncStatus } from '../../core/recovery';
import { fmtCountdown } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { audioReady } from '../../lib/audio';
import { armAlarms, useArmedKey } from '../../lib/alarm';
import { getStarter } from '../../core/species';
import { useWakeLock } from '../../lib/wakeLock';
import { Fold, NextButton } from '../ui';
import { TimingScene } from '../TimingScene';
import { STEP, countdownSteps } from '../../content/timingScenes';
import { TimelineSettings } from '../TimelineSettings';
import { MistakeWizard } from '../MistakeWizard';
import { ResetMenu } from '../ResetMenu';
import { useConfirm } from '../ConfirmDialog';
import { RESET_INFO } from '../../core/recovery';

/** ms around each press during which "지금 누르세요" is shown */
const PRESS_WINDOW = 350;

export type Phase = 'before1' | 'between' | 'done';

export function useLivePlan() {
  const { session, settings } = useStore();
  const plan = session.plan;
  const stopped = !!plan?.stoppedAt;
  const now = useNow(!!plan && !stopped, 16);
  return useMemo(() => {
    if (!plan) return null;
    const lead = settings.inputLeadMs;
    const p1 = plan.plan.press1Time - lead;
    const p2 = plan.plan.press2Time - lead;
    const phase: Phase = now < p1 + 1500 ? 'before1' : now < p2 + 1500 ? 'between' : 'done';
    const next = phase === 'before1' ? p1 : p2;
    const pressNow = !stopped && phase !== 'done' && Math.abs(next - now) <= PRESS_WINDOW;
    const eventsDone = plan.plan.events.filter((e) => e.time <= now).length;
    return { plan, p1, p2, phase, now, next, pressNow, eventsDone, stopped };
  }, [plan, now, settings.inputLeadMs, stopped]);
}

/** The countdown page puts its own guidance in the centre of the screen (see CountdownStep). */
export function CountdownGuide() {
  return null;
}

const SYNC_TONE = { good: 'green', caution: 'yellow', uncertain: 'red', none: 'red' } as const;

export function CountdownStep() {
  const { session, settings } = useStore();
  const { go } = useNav();
  const live = useLivePlan();
  const armed = useArmedKey();
  const planner = usePlanner();
  const confirm = useConfirm();
  const [wizard, setWizard] = useState(false);
  const [resets, setResets] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const adv = settings.mode === 'advanced';
  const starter = getStarter(settings.starterId);
  useWakeLock(!!live && !live.stopped && live.phase !== 'done');
  const { anchor, plan, target } = session;
  const sync = syncStatus(anchor, live?.now ?? Date.now());

  const doRecalc = async () => {
    setBusy(true);
    try {
      const r = await planner.recalc();
      setMsg(r);
      if (!r.ok && r.needReident) go('lake');
    } finally {
      setBusy(false);
    }
  };
  const doNewTarget = async () => {
    setBusy(true);
    try {
      setMsg(await planner.autoPick());
    } finally {
      setBusy(false);
    }
  };

  const bottom = (
    <>
      <div className="cd-bottom" role="group" aria-label="카운트다운 조작">
        <button disabled={!plan || !!plan.stoppedAt} onClick={() => { planner.stopTimer(); setMsg({ ok: true, text: '타이머를 멈췄습니다. 알림이 모두 취소되었습니다. 이어서 하려면 ‘타이밍 다시 계산’을 누르세요.' }); }}><span className="ic" aria-hidden="true">⏹</span><span>타이머 중지</span></button>
        <button className="primary" disabled={busy || !anchor} onClick={() => void doRecalc()}><span className="ic" aria-hidden="true">🔁</span><span>타이밍 다시 계산</span></button>
        <button className="warn" onClick={() => setWizard(true)}><span className="ic" aria-hidden="true">😵</span><span>잘못 눌렀어요</span></button>
        <button onClick={() => setResets((v) => !v)}><span className="ic" aria-hidden="true">♻️</span><span>초기화</span></button>
      </div>
      <div className="cd-more" role="group" aria-label="추가 조작">
        <button disabled={!plan} onClick={async () => {
          if (await confirm({ title: RESET_INFO.timer.label + '할까요?', list: RESET_INFO.timer, ok: '타이머 초기화' })) {
            planner.applyReset('timer');
            setMsg({ ok: true, text: '타이머를 초기화했습니다. 목표는 그대로입니다. ‘타이밍 다시 계산’으로 지금 시각 기준 새 타이밍을 만드세요.' });
          }
        }}>타이머 초기화</button>
        <button disabled={busy || !anchor || !session.seed} onClick={() => void doNewTarget()}>🔎 새로운 이로치 목표 검색</button>
        <button onClick={() => go('lake')}>← 이전 단계 (3단계)</button>
        <button className="danger" onClick={async () => {
          if (await confirm({ title: RESET_INFO.all.label + '할까요?', list: RESET_INFO.all, ok: '전체 초기화' })) {
            planner.applyReset('all');
            go('eye');
          }
        }}>전체 난수 분석 초기화</button>
      </div>
      {resets && <ResetMenu onDone={(s) => { setResets(false); if (s === 'seed' || s === 'all') go('eye'); else if (s === 'reident') go('lake'); }} />}
      {msg && <p className={msg.ok ? 'ok-text' : 'error-text'} role="status"><b>{msg.text}</b></p>}
      {wizard && <MistakeWizard onClose={() => setWizard(false)} />}
    </>
  );

  if (!live || !plan) {
    return (
      <section>
        <div className="cd-top card">
          <div><b>4 / 5 단계 · 카운트다운</b></div>
          <span className={`syncbadge tone-${SYNC_TONE[sync.level]}`}>{sync.text}</span>
        </div>
        <p>아직 타이밍이 계산되지 않았습니다.{anchor ? ' 다시 찾기 결과가 있으면 ‘타이밍 다시 계산’이나 ‘새로운 이로치 목표 검색’으로 바로 만들 수 있습니다.' : ''}</p>
        {!anchor && <NextButton onClick={() => go('lake')}>← 3단계로 가기</NextButton>}
        {bottom}
      </section>
    );
  }

  const isArmed = armed === plan.createdAt;
  const arm = () => armAlarms(plan.createdAt, settings.sound ? [live.p1, live.p2] : []);
  const cfg = { ...settings.timeline, npc: anchor?.npc ?? settings.timeline.npc };
  const current = anchor ? counterAt(anchor.anchor, cfg, live.now) : null;
  const flash = settings.flash && live.pressNow;
  const steps = countdownSteps(live.phase);
  const which = live.stopped ? '타이머 중지됨' : live.phase === 'before1' ? '1차 A' : live.phase === 'between' ? '2차 A' : '마지막 · 스타팅 선택 확정';

  return (
    <section className="countdown-page">
      {/* top: step, which press, sync */}
      <div className="cd-top card">
        <div><b>4 / 5 단계 · 카운트다운</b></div>
        <div className={`cd-which ${live.stopped ? 'stopped' : ''}`}>{which}</div>
        <span className={`syncbadge tone-${SYNC_TONE[sync.level]}`} data-sync={sync.level}>{sync.text}</span>
      </div>

      {/* centre: scene, Korean line, action, ms countdown */}
      {!live.stopped && !isArmed && live.phase !== 'done' && (
        <button className="big primary wide-btn armbtn" onClick={arm}>🔔 알림 켜기 (꼭 눌러 주세요)</button>
      )}
      {isArmed && !audioReady() && settings.sound && <p className="warn-text">소리가 준비되지 않았습니다. 무음 스위치를 확인하고 ‘알림 다시 켜기’를 누르세요.</p>}
      <div className={`timeline card ${flash ? 'flash' : ''} ${live.pressNow ? 'pressnow' : ''}`}>
        {live.stopped ? (
          <div className="tl-stopped">
            <div className="countdown mono muted">--.---</div>
            <p>타이머가 멈춰 있습니다. 알림은 울리지 않습니다. 게임이 아직 1차 A 대사 창이면 <b>‘타이밍 다시 계산’</b>을 누르세요.</p>
          </div>
        ) : live.phase !== 'done' ? (
          <>
            {live.pressNow ? (
              <div className="pressnow-text">지금 누르세요!</div>
            ) : (
              <div className="countdown mono" aria-label="남은 시간">{fmtCountdown(live.next - live.now)}</div>
            )}
            <div className="muted">{live.phase === 'before1' ? `그다음: 2차 A (1차 A ${fmtCountdown(live.p2 - live.p1)} 뒤)` : `${STEP.a2.title} — ${STEP.a1after.title}에 나온 ‘박사’ 대사 창에서`}
              {adv && live.phase === 'between' && ` · 찌르꼬 ${plan.press2Event}번째 깜빡임 (지금 ${Math.min(live.eventsDone, plan.press2Event)}번째)`}</div>
            <div className="row">
              <button className="big" onClick={arm}>{isArmed ? '알림 다시 켜기' : '알림 켜기'}</button>
            </div>
            <p className="muted small">3·2·1 짧은 삐 소리 뒤 <b>긴 삐 소리에 맞춰 A</b>.{settings.flash ? ' 화면도 누를 순간에 번쩍입니다.' : ''} 무음 모드에서는 소리가 나지 않습니다.</p>
          </>
        ) : (
          <div className="tl-done">
            <div className="tl-which ok-text">1차 A와 2차 A가 모두 끝났습니다</div>
            <p>이제 타이밍을 맞출 A는 없습니다. 찌르꼬 장면의 대사를 평소처럼 넘긴 뒤, 가방에서 <b>{starter.nameKo}</b>를 고르고 확인 창에서 <b>‘예’</b>를 누르세요. 선택 확정은 2차 A와 다른 과정입니다.</p>
          </div>
        )}
      </div>
      <TimingScene key={steps.now} step={steps.now} starter={starter.nameKo} compact />
      {steps.next && (
        <Fold title={`다음 화면 미리 보기: ${STEP[steps.next].title}`}>
          <TimingScene step={steps.next} starter={starter.nameKo} compact />
        </Fold>
      )}
      {live.phase === 'done' && <NextButton onClick={() => go('result')}>다음: 5단계 결과 입력 →</NextButton>}

      {/* bottom: recovery */}
      {bottom}

      <Fold title="하지 말아야 할 것">
        <ul>
          <li>짧은 삐 소리(3·2·1)에 누르지 마세요. 마지막 긴 소리에 누릅니다.</li>
          <li>1차 A 전에 대사를 넘기지 마세요. 1차 A 뒤에는 ‘박사’ 대사 창을 넘기지 말고 2차 A를 기다리세요.</li>
          <li>카운트다운 중 다른 앱으로 가지 마세요.</li>
        </ul>
      </Fold>
      <Fold title={adv ? '세부 계산 (Project_Xs 방식)' : '세부 계산 보기'}>
        <p className="mono small">현재 난수 {current} · 1차 A 시점 난수 {plan.plan.c1} · 목표 {target?.advances}</p>
        <ul className="mono small">
          <li>1차 A: 난수 {plan.plan.c1} (+1 소비, 지연 {settings.timeline.advanceDelay1})</li>
          {plan.plan.events.map((e) => (
            <li key={e.index} className={e.isPress2 ? 'sel' : ''}>
              찌르꼬 #{e.index} {fmtCountdown(e.time - plan.plan.press1Time)}초 뒤 → 난수 {e.counter}{e.isPress2 ? ` ← 2차 A (+${settings.timeline.advanceDelay2})` : ''}
            </li>
          ))}
          <li>생성 예상 난수 = {plan.plan.c1} + {settings.timeline.advanceDelay1} + {plan.press2Event} + {settings.timeline.advanceDelay2} = {plan.plan.targetCounter}</li>
        </ul>
      </Fold>
      {adv && (
        <Fold title="고급: 지연값 설정 (바꾸면 ‘타이밍 다시 계산’)">
          <TimelineSettings />
        </Fold>
      )}
    </section>
  );
}
