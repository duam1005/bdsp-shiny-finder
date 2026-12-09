import { useState } from 'react';
import { useStore } from '../state/store';
import { useNav } from '../state/nav';
import { usePlanner } from '../state/planner';
import { diagnose, syncStatus, type Diagnosis, type GameScreen } from '../core/recovery';

/**
 * "잘못 눌렀어요": asks where the mistake happened and what the game shows now, then runs the matching recovery
 * (situations A–D in core/recovery.ts) instead of only resetting the countdown.
 */
export function MistakeWizard({ onClose }: { onClose: () => void }) {
  const { session } = useStore();
  const { go } = useNav();
  const planner = usePlanner();
  const [appOnly, setAppOnly] = useState<boolean | null>(null);
  const [result, setResult] = useState<{ d: Diagnosis; msg: string | null; ok: boolean; needReident: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const run = async (screen: GameScreen) => {
    const d = diagnose(!!appOnly, screen);
    setBusy(true);
    let msg: string | null = null;
    let ok = true;
    let needReident = false;
    try {
      // automatic part first: alarms are always cancelled before anything else
      if (d.actions.includes('stop-plan') || d.actions.includes('cancel-alarms')) planner.stopTimer();
      if (d.actions.includes('invalidate-rng')) planner.applyReset('seed');
      if (d.actions.includes('recalc')) {
        const r = await planner.recalc();
        msg = r.text;
        ok = r.ok;
        needReident = !r.ok && !!r.needReident;
      }
    } finally {
      setBusy(false);
    }
    setResult({ d, msg, ok, needReident });
  };

  const sync = syncStatus(session.anchor, Date.now());
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="mw-title">
      <div className="modal wizard">
        <h3 id="mw-title">😵 잘못 눌렀어요</h3>
        {!result && appOnly === null && (
          <>
            <p><b>어디서 잘못 눌렀나요?</b></p>
            <button className="big wide-btn" onClick={() => setAppOnly(true)}>📱 앱 버튼을 잘못 눌렀어요<br /><span className="small muted">스위치 A는 누르지 않았어요 (알림을 잘못 켬/끔, 다른 화면으로 감 등)</span></button>
            <button className="big wide-btn" onClick={() => setAppOnly(false)}>🎮 스위치에서 A를 잘못 눌렀어요<br /><span className="small muted">너무 일찍/늦게 눌렀거나, 놓쳤거나, 대사를 넘겼어요</span></button>
            <button className="big wide-btn" onClick={() => void run('restarted')}>🔌 게임을 껐거나 다시 시작했어요</button>
          </>
        )}
        {!result && appOnly !== null && (
          <>
            <p><b>지금 게임 화면이 어디인가요?</b> (스위치 화면을 보고 고르세요)</p>
            <button className="big wide-btn" disabled={busy} onClick={() => void run('lakeBox')}>① 아직 호수의 1차 A 대사 창 그대로예요<br /><span className="small muted">‘박사’ 이야기 대사가 아직 안 나왔어요</span></button>
            <button className="big wide-btn" disabled={busy} onClick={() => void run('professorBox')}>② ‘박사’ 이야기 대사 창이에요<br /><span className="small muted">1차 A가 이미 눌렸어요 (2차 A는 아직)</span></button>
            <button className="big wide-btn" disabled={busy} onClick={() => void run('afterA2')}>③ 찌르꼬 장면이거나 그 뒤예요<br /><span className="small muted">2차 A를 놓쳤거나 다른 때 눌렀어요</span></button>
            <button className="big wide-btn" disabled={busy} onClick={() => void run('restarted')}>④ 게임을 다시 시작했어요</button>
            <p className="small muted">현재 {sync.text}</p>
          </>
        )}
        {result && (
          <>
            <div className={`alert ${result.d.recoverable ? 'ok' : 'error'}`}>
              <b>상황 {result.d.situation}: {result.d.recoverable ? '이 시도를 이어갈 수 있습니다' : '이 시도는 다시 시작해야 합니다'}</b>
              {!result.d.verified && <span>검증된 복구 방법이 없는 상황입니다.</span>}
            </div>
            <ol>{result.d.steps.map((s) => <li key={s}>{s}</li>)}</ol>
            {result.msg && <p className={result.ok ? 'ok-text' : 'error-text'}><b>{result.msg}</b></p>}
            <div className="row">
              {result.d.situation === 'A' && result.ok && <button className="big primary" onClick={onClose}>카운트다운으로 돌아가기</button>}
              {result.d.situation === 'A' && result.needReident && (
                <button className="big primary" onClick={() => { onClose(); go('lake'); }}>3단계 다시 찾기로 (같은 대사 창에서)</button>
              )}
              {(result.d.situation === 'B' || result.d.situation === 'C') && (
                <button className="big primary" onClick={() => { planner.applyReset('seed'); onClose(); go('eye'); }}>게임을 다시 시작했어요 → 2단계부터</button>
              )}
              {result.d.situation === 'C' && <button className="big" onClick={() => { onClose(); go('result'); }}>연습으로 결과 기록하기 (5단계)</button>}
              {result.d.situation === 'D' && <button className="big primary" onClick={() => { onClose(); go('eye'); }}>2단계 눈 분석으로</button>}
            </div>
          </>
        )}
        <button className="link" onClick={onClose}>닫기</button>
      </div>
    </div>
  );
}
