import { useMemo } from 'react';
import { useStore } from '../../state/store';
import { useNav } from '../../state/nav';
import { counterAt } from '../../core/starterTimeline';
import { fmtCountdown } from '../../lib/time';
import { useNow } from '../../lib/useNow';
import { audioReady } from '../../lib/audio';
import { armAlarms, useArmedKey } from '../../lib/alarm';
import { getStarter } from '../../core/species';
import { useWakeLock } from '../../lib/wakeLock';
import { ActionBox, Fold, NextButton } from '../ui';
import { MockScreen } from '../Illust';
import { TimelineSettings } from '../TimelineSettings';

/** ms around each press during which "지금 누르세요" is shown */
const PRESS_WINDOW = 350;

export type Phase = 'before1' | 'between' | 'done';

export function useLivePlan() {
  const { session, settings } = useStore();
  const plan = session.plan;
  const now = useNow(!!plan, 16);
  return useMemo(() => {
    if (!plan) return null;
    const lead = settings.inputLeadMs;
    const p1 = plan.plan.press1Time - lead;
    const p2 = plan.plan.press2Time - lead;
    const phase: Phase = now < p1 + 1500 ? 'before1' : now < p2 + 1500 ? 'between' : 'done';
    const next = phase === 'before1' ? p1 : p2;
    const pressNow = phase !== 'done' && Math.abs(next - now) <= PRESS_WINDOW;
    const eventsDone = plan.plan.events.filter((e) => e.time <= now).length;
    return { plan, p1, p2, phase, now, next, pressNow, eventsDone };
  }, [plan, now, settings.inputLeadMs]);
}

export function CountdownGuide() {
  const live = useLivePlan();
  const armed = useArmedKey();
  const { session } = useStore();
  const starter = getStarter(useStore().settings.starterId);
  if (!live) {
    return (
      <ActionBox tone="warn" doNow={[{ text: '3단계에서 다시 찾기와 타이밍 계산을 먼저 끝내세요.' }]} dont={[{ text: '계산 없이 감으로 누르지 마세요.' }]} success={[{ text: '타이밍 계산 완료', done: false }]} />
    );
  }
  const isArmed = armed === session.plan?.createdAt;
  const doNow =
    live.phase === 'before1'
      ? [isArmed ? '대사 창(용식과 대화)을 그대로 두고 기다리세요.' : '‘알림 켜기’를 먼저 누르세요.', '긴 삐 소리 + 화면 번쩍 = 1차 A']
      : live.phase === 'between'
        ? ['찌르꼬가 나타나는 장면입니다. 대사 창에서 기다리세요.', '긴 삐 소리 + 화면 번쩍 = 2차 A']
        : [`가방에서 ${starter.nameKo}를 고르고 ‘예’를 누르세요. 서두르지 않아도 됩니다.`, '그다음 5단계에서 결과를 입력하세요.'];
  return (
    <ActionBox
      tone={live.phase === 'done' ? 'ok' : 'progress'}
      doNow={doNow.map((text) => ({ text }))}
      dont={[
        { text: '짧은 삐 소리(3·2·1)에 누르지 마세요. 마지막 긴 소리에 누릅니다.' },
        { text: '1차 A 전에 대사를 넘기지 마세요.' },
        { text: '카운트다운 중 다른 앱으로 가지 마세요.' },
      ]}
      success={[
        { text: '알림 켜짐', done: isArmed },
        { text: '1차 A 입력', done: live.phase !== 'before1' },
        { text: '2차 A 입력', done: live.phase === 'done' },
      ]}
    />
  );
}

export function CountdownStep() {
  const { session, settings } = useStore();
  const { go } = useNav();
  const live = useLivePlan();
  const armed = useArmedKey();
  const adv = settings.mode === 'advanced';
  const starter = getStarter(settings.starterId);
  useWakeLock(!!live && live.phase !== 'done');
  const { anchor, plan, target } = session;
  if (!live || !plan) {
    return (
      <section>
        <p>아직 타이밍이 계산되지 않았습니다.</p>
        <NextButton onClick={() => go('lake')}>← 3단계로 가기</NextButton>
      </section>
    );
  }
  const isArmed = armed === plan.createdAt;
  const arm = () => armAlarms(plan.createdAt, settings.sound ? [live.p1, live.p2] : []);
  const cfg = { ...settings.timeline, npc: anchor?.npc ?? settings.timeline.npc };
  const current = anchor ? counterAt(anchor.anchor, cfg, live.now) : null;
  const flash = settings.flash && live.pressNow;
  const which = live.phase === 'before1' ? '1차 A' : '2차 A';
  return (
    <section>
      {!isArmed && live.phase !== 'done' && (
        <button className="big primary wide-btn armbtn" onClick={arm}>🔔 알림 켜기 (꼭 눌러 주세요)</button>
      )}
      {isArmed && !audioReady() && settings.sound && <p className="warn-text">소리가 준비되지 않았습니다. 무음 스위치를 확인하고 ‘알림 다시 켜기’를 누르세요.</p>}
      <div className={`timeline card ${flash ? 'flash' : ''} ${live.pressNow ? 'pressnow' : ''}`}>
        {live.phase !== 'done' ? (
          <>
            <div className="tl-which">{which}</div>
            <div className="tl-label">
              {live.phase === 'before1'
                ? '마음호수 · 용식과 대화 중인 대사 창에서'
                : `찌르꼬 장면의 대사 창에서${adv ? ` (찌르꼬 ${plan.press2Event}번째 깜빡임 · 지금 ${Math.min(live.eventsDone, plan.press2Event)}번째)` : ''}`}
            </div>
            {live.pressNow ? (
              <div className="pressnow-text">지금 누르세요!</div>
            ) : (
              <div className="countdown mono">{fmtCountdown(live.next - live.now)}</div>
            )}
            {live.phase === 'before1' && (
              <div className="muted">그다음: 2차 A ({fmtCountdown(live.p2 - live.p1)} 뒤)</div>
            )}
          </>
        ) : (
          <div className="tl-done">
            <div className="tl-which ok-text">두 번 모두 끝났습니다</div>
            <p>가방에서 <b>{starter.nameKo}</b>를 고르고 <b>‘예’</b>를 눌러 확정하세요. 이 선택은 서두르지 않아도 됩니다 (원본 도구 계산 기준).</p>
          </div>
        )}
        <div className="row">
          {live.phase !== 'done' && (
            <button className="big" onClick={arm}>{isArmed ? '알림 다시 켜기' : '알림 켜기'}</button>
          )}
        </div>
        <p className="muted">3·2·1 짧은 삐 소리 뒤 <b>긴 삐 소리에 맞춰 A</b>.{settings.flash ? ' 화면도 누를 순간에 번쩍입니다.' : ''} 무음 모드에서는 소리가 나지 않습니다.</p>
      </div>
      {live.phase === 'before1' && (
        <MockScreen scene="마음호수 · 용식과 대화" line="(1차 A를 누를 대사 창 — 영문판 다음 대사: “I heard them say professor…”)" badge={isArmed ? '🔔 알림 대기 중' : '🔕 알림 꺼짐'} />
      )}
      {live.phase === 'done' ? (
        <NextButton onClick={() => go('result')}>다음: 5단계 결과 입력 →</NextButton>
      ) : (
        <button className="link" onClick={() => go('aButton')}>A 버튼 타이밍 자세히 보기</button>
      )}
      {live.phase === 'between' && (
        <p className="muted">1차 A를 못 눌렀다면(아직 같은 대사 창) 게임은 그대로 두고{' '}
          <button className="link" onClick={() => go('lake')}>3단계에서 ‘가장 가까운 이로치로 다시 고르기’</button>를 누르세요.</p>
      )}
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
        <Fold title="고급: 지연값 설정 (바꾸면 3단계에서 다시 계산)">
          <TimelineSettings />
        </Fold>
      )}
    </section>
  );
}
