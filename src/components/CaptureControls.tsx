import { useCapture, type CaptureMode } from '../state/capture';
import { useStore } from '../state/store';
import { BlinkList } from './BlinkList';
import { fmtDuration, nowMs } from '../lib/time';
import { useNow } from '../lib/useNow';
import { useState } from 'react';
import { useWakeLock } from '../lib/wakeLock';
import { Fold } from './ui';

/** Shared blink-measurement UI used by seed finding (step 2) and finding again (step 3). */
export function CaptureControls({ purpose, goal, label, minimum }: { purpose: string; goal: number; label: string; minimum: number }) {
  const cap = useCapture();
  const { settings } = useStore();
  const adv = settings.mode === 'advanced';
  const [mode, setMode] = useState<CaptureMode>('camera');
  const c = cap.capture;
  const mine = c.purpose === purpose;
  const running = mine && c.running;
  useNow(running, 250);
  const wake = useWakeLock(running);
  const ready = mode === 'manual' || (cap.cameraOn && !!cap.eye.template);
  const n = mine ? c.blinks.length : 0;
  const pct = Math.min(100, Math.round((n / goal) * 100));
  const uncertain = mine ? c.blinks.filter((b) => b.intervalUncertain || b.typeUncertain).length : 0;
  return (
    <div className="capture card">
      {mode === 'manual' && (
        <p className="hint">
          수동 입력: 캐릭터가 깜빡일 때마다 아래 큰 버튼을 누르세요. 두 번 깜빡이면 0.7초 안에 한 번 더 누르세요.
          손으로 누르면 반응 속도 차이 때문에 카메라보다 실패하기 쉽습니다.
        </p>
      )}
      <div className="row">
        {!running ? (
          <button className="big primary" disabled={!ready} onClick={() => cap.startCapture(goal, mode, purpose)}>
            {n > 0 ? `처음부터 다시 ${label}` : `${label} 시작`} ({goal}번)
          </button>
        ) : (
          <button className="big danger" onClick={cap.stopCapture}>측정 멈추기</button>
        )}
      </div>
      {!ready && <p className="warn-text">먼저 위에서 카메라를 켜고, 눈 네모와 기준 이미지를 준비하세요.</p>}
      {running && c.mode === 'manual' && <button className="tap" onClick={cap.tap}>깜빡임!</button>}
      {mine && (
        <div className="progressbox">
          <div className="pbar" aria-hidden><div style={{ width: `${pct}%` }} /></div>
          <p className="progress">
            깜빡임 <b className="mono">{n}</b> / {goal}번
            {running && <> · 경과 {fmtDuration((nowMs() - c.startedAt) / 1000)}</>}
            {!running && n > 0 && n < minimum && <span className="warn-text"> · 최소 {minimum}번 필요</span>}
          </p>
          {running && <p className="muted">아이폰과 게임을 건드리지 말고 기다리세요. 다른 화면으로 가도 측정은 계속됩니다.</p>}
          {!running && c.interrupted && (
            <p className="error">카메라가 끊겨 이 기록은 이어지지 않습니다. 계산에 쓰지 않으니 ‘처음부터 다시’를 누르세요.</p>
          )}
          {c.motions > 0 && <p className="warn-text">대기 모션·눈 가림 {c.motions}번 감지 — 그 구간은 자동으로 뺐습니다.</p>}
          {c.droppedFrames > 30 && <p className="warn-text">프레임 누락 약 {c.droppedFrames}장 — 저전력 모드를 끄고 다른 앱을 닫으세요.</p>}
          {running && wake === 'unsupported' && <p className="warn-text">이 기기는 화면 꺼짐 방지를 지원하지 않습니다 — 자동 잠금을 ‘안 함’으로 바꾸세요.</p>}
        </div>
      )}
      <Fold title={`기록 목록 보기${uncertain ? ` (확인 필요 ${uncertain}개)` : ''}`} open={adv && n > 0}>
        <p className="muted small">노란 줄은 판정이 애매한 기록입니다. 계산이 실패하면 앱이 이 기록들을 바꿔 가며 자동 보정을 시도합니다. 명백히 잘못된 기록만 지우세요.</p>
        {mine ? <BlinkList blinks={c.blinks} onRemove={cap.removeAt} onToggle={cap.toggleType} disabled={running} /> : <p className="muted">아직 기록이 없습니다.</p>}
      </Fold>
      <Fold title="카메라가 안 될 때: 직접 눌러서 기록하기">
        <div className="seg" role="radiogroup" aria-label="입력 방식">
          <button className={mode === 'camera' ? 'on' : ''} disabled={running} onClick={() => setMode('camera')}>카메라 자동 감지</button>
          <button className={mode === 'manual' ? 'on' : ''} disabled={running} onClick={() => setMode('manual')}>손으로 누르기</button>
        </div>
      </Fold>
    </div>
  );
}
