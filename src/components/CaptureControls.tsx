import { useCapture, type CaptureMode } from '../state/capture';
import { useStore } from '../state/store';
import { BlinkList } from './BlinkList';
import { ScoreGraph } from './CameraView';
import { fmtDuration, nowMs } from '../lib/time';
import { useNow } from '../lib/useNow';
import { useState } from 'react';
import { useWakeLock } from '../lib/wakeLock';

/** Shared blink-capture UI used by seed finding and re-identification. */
export function CaptureControls({ purpose, goal, label }: { purpose: string; goal: number; label: string }) {
  const cap = useCapture();
  const { settings } = useStore();
  const [mode, setMode] = useState<CaptureMode>('camera');
  const c = cap.capture;
  const mine = c.purpose === purpose;
  const running = mine && c.running;
  useNow(running, 250);
  const wake = useWakeLock(running);
  const ready = mode === 'manual' || (cap.cameraOn && !!settings.template);
  return (
    <div className="capture">
      <div className="seg" role="radiogroup" aria-label="입력 방식">
        <button className={mode === 'camera' ? 'on' : ''} disabled={running} onClick={() => setMode('camera')}>카메라 자동 감지</button>
        <button className={mode === 'manual' ? 'on' : ''} disabled={running} onClick={() => setMode('manual')}>수동 탭</button>
      </div>
      {mode === 'camera' && (
        <>
          <ScoreGraph />
          {!cap.cameraOn && <p className="warn-text">‘카메라’ 탭에서 카메라를 켜고 눈 영역·템플릿을 먼저 설정하세요.</p>}
        </>
      )}
      {mode === 'manual' && (
        <p className="muted">
          캐릭터가 깜빡일 때마다 아래 큰 버튼을 누르세요. 두 번 깜빡이면 0.7초 안에 한 번 더 누르세요.
          수동 입력은 반응 속도 오차가 커서 카메라보다 실패하기 쉽습니다.
        </p>
      )}
      <div className="row">
        {!running ? (
          <button className="big primary" disabled={!ready} onClick={() => cap.startCapture(goal, mode, purpose)}>
            {label} 시작 ({goal}회)
          </button>
        ) : (
          <button className="big" onClick={cap.stopCapture}>측정 중지</button>
        )}
        {mine && !running && c.blinks.length > 0 && (
          <button className="big" onClick={cap.resetCapture}>기록 지우기</button>
        )}
      </div>
      {running && c.mode === 'manual' && (
        <button className="tap" onClick={cap.tap}>깜빡임!</button>
      )}
      {mine && (
        <p className="progress">
          <b className="mono">{c.blinks.length}</b> / {goal}회
          {running && <> · 경과 {fmtDuration((nowMs() - c.startedAt) / 1000)}</>}
          {c.droppedFrames > 0 && <> · 프레임 누락 약 {c.droppedFrames}장</>}
          {running && wake === 'unsupported' && <> · <span className="warn-text">화면 꺼짐 방지 미지원 — 자동 잠금을 ‘안 함’으로</span></>}
        </p>
      )}
      {mine && <BlinkList blinks={c.blinks} onRemove={cap.removeAt} onToggle={cap.toggleType} disabled={running} />}
    </div>
  );
}
