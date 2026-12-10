import { useCapture, breakText } from '../state/capture';
import { STALL_HINT, STATUS_TEXT, diagnoseCamera } from '../vision/cameraController';
import { useConfirm } from './ConfirmDialog';
import { RESET_INFO } from '../core/recovery';
import { FrameHealth, LatencyControl, SourcePicker } from './VideoSource';
import { isDesktopBrowser } from '../vision/camera';
import { useStore } from '../state/store';
import { STILL_MS } from '../vision/sources';

const TONE: Record<string, string> = {
  off: 'gray', starting: 'blue', needTap: 'yellow', live: 'green', stalled: 'yellow', reconnecting: 'blue', failed: 'red',
};

const LOCK_TEXT = { locked: '고정됨', unsupported: '이 기기·브라우저 미지원 (자동 초점 사용)', off: '사용 안 함', failed: '적용 시 영상이 멈춰 해제함', pending: '확인 중…' };

/** Camera state, measured quality and the four recovery buttons. Shown in steps 2 and 3. */
export function CameraStatus() {
  const cap = useCapture();
  const confirm = useConfirm();
  const st = cap.camStatus;
  const info = cap.camInfo;
  const busy = st === 'starting' || st === 'reconnecting';
  const measuring = cap.capture.running && cap.capture.mode === 'camera';
  const diag = diagnoseCamera(info, st);
  const desktop = isDesktopBrowser();
  const { settings } = useStore();
  const adv = settings.mode === 'advanced';
  const askMeasuring = async (what: string) =>
    !measuring || confirm({
      title: `${what}할까요?`,
      body: '지금 깜빡임을 측정하는 중입니다. 카메라가 끊기면 기록이 이어지지 않아 이번 측정은 처음부터 다시 해야 합니다.',
      ok: what,
    });

  return (
    <div className={`camstatus tone-${TONE[st]}`} data-status={st}>
      <div className="cs-head">
        <span className={`cs-dot tone-${TONE[st]}`} aria-hidden />
        <b role="status" aria-live="polite">{STATUS_TEXT[st]}</b>
        {st === 'live' && info.width > 0 && (
          <span className="mono small">
            {info.width}×{info.height} · 실제 {info.measuredFps ? info.measuredFps.toFixed(1) : '–'}fps{info.reportedFps ? ` · 장치 ${info.reportedFps.toFixed(0)}` : ''}{info.requestedFps ? ` (요청 ${info.requestedFps})` : ''}
          </span>
        )}
      </div>

      {st === 'stalled' && info.stall && <p className="small" data-stall={info.stall}>{STALL_HINT[info.stall]}</p>}
      {st === 'live' && info.still && (
        <p className="error small" data-still>
          ⚠️ 정지 화면: 프레임은 들어오지만 {STILL_MS / 1000}초 넘게 그림이 전혀 바뀌지 않습니다. 아이폰 앱이 꺼졌거나 연결이 끊겼을 수 있습니다
          (Iriun: 아이폰 앱 화면 켜기 · OBS: ‘가상 카메라 시작’ · Camo: Camo Studio에서 아이폰 연결 확인). 측정 중이었다면 그 측정은 다시 해야 합니다.
        </p>
      )}
      <FrameHealth />
      {st === 'off' && (
        <button className="big primary wide-btn" onClick={() => void cap.startCamera()}>카메라 켜기</button>
      )}
      {busy && <p className="muted">권한을 묻는 창이 뜨면 ‘허용’을 누르세요. 몇 초 걸릴 수 있습니다.</p>}
      {st === 'needTap' && (
        <button className="big primary wide-btn" onClick={() => void cap.tapToPlay()}>▶ 영상 시작 (한 번 눌러 주세요)</button>
      )}
      {st === 'failed' && cap.cameraError && <p className="error">{cap.cameraError}</p>}
      {cap.notice && st === 'off' && <p className="muted">{cap.notice}</p>}
      {cap.roiMismatch && (
        <p className="error">화면 방향이 바뀌어 눈 영역이 맞지 않습니다. 네모를 그린 때와 같은 방향(가로/세로)으로 돌리거나, 네모를 다시 그리세요. 그동안은 측정하지 않습니다.</p>
      )}
      {cap.lastBreak && cap.lastBreak.impact !== 'none' && (
        <div className="alert error">
          <b>⚠️ 측정이 중단되었습니다 ({breakText(cap.lastBreak.reason)})</b>
          <span>
            카메라가 끊긴 동안의 깜빡임은 알 수 없어서 기록을 이어 붙이지 않습니다.{' '}
            {cap.lastBreak.impact === 'remeasure-seed' ? '시드 측정을 처음부터 다시 하세요 (게임은 그대로 두면 됩니다).' : '다시 찾기 측정을 다시 하세요 (게임은 같은 대사 창 그대로).'}
          </span>
        </div>
      )}
      {cap.lastBreak && cap.lastBreak.impact === 'none' && st === 'live' && (
        <p className="muted small">카메라가 잠시 끊겼다가 다시 연결되었습니다 ({breakText(cap.lastBreak.reason)}). 측정 중이 아니어서 저장된 결과에는 영향이 없습니다.</p>
      )}

      {(desktop || adv || !!settings.camera.forcedId) && <SourcePicker guard={askMeasuring} />}
      {st !== 'off' && (
        <div className="cs-buttons">
          <button disabled={busy} onClick={async () => (await askMeasuring('카메라 다시 연결')) && void cap.reconnectCamera()}>🔄 카메라 다시 연결</button>
          <button disabled={busy} onClick={async () => {
            const ok = await confirm({ title: RESET_INFO.camera.label + '할까요?', list: RESET_INFO.camera, ok: '초기화', body: measuring ? '측정 중이면 이번 측정은 다시 해야 합니다.' : undefined });
            if (ok) void cap.resetCamera();
          }}>♻️ 카메라 초기화</button>
          <button onClick={async () => (await askMeasuring('카메라 끄기')) && cap.stopCamera()}>⏹ 카메라 끄기</button>
          <button disabled={busy} onClick={async () => {
            const ok = await confirm({
              title: '카메라 설정을 기본값으로 되돌릴까요?',
              list: { deletes: ['고른 렌즈', '직접 고른 입력 장치(강제 지정)', '초당 프레임 제한(30fps 기억)', '초점 고정 실패 기록'], keeps: ['눈 영역·기준 이미지', '영상 지연 보정값', '시드·다시 찾기·목표'] },
              ok: '설정 초기화',
            });
            if (ok) cap.resetCameraSettings();
          }}>⚙️ 카메라 설정 초기화</button>
        </div>
      )}

      {st === 'live' && (
        <details className="fold">
          <summary>카메라 품질 자동 진단: <b className={diag.grade === 'good' ? 'ok-text' : diag.grade === 'ok' ? 'warn-text' : 'error-text'}>{diag.grade === 'good' ? '좋음' : diag.grade === 'ok' ? '보통' : '나쁨'}</b></summary>
          <ul className="small">
            {diag.notes.map((n) => <li key={n}>{n}</li>)}
            <li>렌즈: {info.label || '알 수 없음'}</li>
            <li>초점·노출 고정: {LOCK_TEXT[info.lock]}</li>
            <li>빠진 프레임 {info.drops} · 반복 프레임 {info.repeats} · 다시 연결 {info.reconnects}회</li>
          </ul>
        </details>
      )}
      {(desktop || cap.latencyIsCustom) && st !== 'off' && <LatencyControl />}
    </div>
  );
}
