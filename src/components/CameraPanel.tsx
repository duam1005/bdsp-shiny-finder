import { useCapture } from '../state/capture';
import { useStore } from '../state/store';
import { ScoreGraph } from './CameraView';

export function CameraPanel() {
  const cap = useCapture();
  const { settings, setSettings } = useStore();
  return (
    <section>
      <h2>카메라 · 눈 영역 설정</h2>
      <ol className="steps">
        <li>아이폰을 거치대에 고정하고 후면 카메라로 TV(또는 스위치 화면)를 정면에서 찍으세요. 손으로 들고 찍으면 오검출이 늘어납니다.</li>
        <li>아래 <b>카메라 켜기</b>를 누르고, 위 화면에서 <b>캐릭터 눈 주위를 손가락으로 드래그</b>해 눈 영역을 지정하세요. (눈보다 조금 넉넉하게)</li>
        <li>캐릭터가 <b>눈을 뜨고 있을 때</b> <b>눈 템플릿 저장</b>을 누르세요.</li>
        <li>일치도 그래프에서 눈을 뜨면 1에 가깝고, 깜빡이면 기준선 아래로 떨어지는지 확인하고 기준값을 조절하세요.</li>
      </ol>
      <div className="row">
        {!cap.cameraOn ? (
          <button className="big primary" onClick={() => void cap.startCamera()}>카메라 켜기</button>
        ) : (
          <button className="big" onClick={cap.stopCamera}>카메라 끄기</button>
        )}
        <button className="big" disabled={!cap.cameraOn || !settings.roi} onClick={() => cap.captureTemplate()}>
          눈 템플릿 저장
        </button>
      </div>
      <p className="muted">
        눈 영역: {settings.roi ? '지정됨' : '미지정'} · 템플릿: {settings.template ? `${settings.template.w}×${settings.template.h}` : '없음'}
        {cap.trackInfo && <> · {cap.trackInfo}</>}
      </p>
      <ScoreGraph />
      <label className="field">
        깜빡임 판정 기준 (일치도가 이 값보다 낮으면 눈 감음): <b className="mono">{settings.threshold.toFixed(2)}</b>
        <input type="range" min={0.3} max={0.99} step={0.01} value={settings.threshold}
          onChange={(e) => setSettings({ threshold: Number(e.target.value) })} />
      </label>
      <label className="field">
        카메라·TV 지연 보정 (ms) — 관측된 깜빡임 시각에서 빼는 값
        <input type="number" inputMode="numeric" value={settings.cameraLatencyMs}
          onChange={(e) => setSettings({ cameraLatencyMs: Number(e.target.value) || 0 })} />
      </label>
      <details>
        <summary>Safari 카메라 주의사항</summary>
        <ul>
          <li>카메라는 HTTPS 주소에서만 동작합니다. 권한을 거부했다면 설정 › Safari › 카메라에서 허용으로 바꾸세요.</li>
          <li>화면이 꺼지거나 다른 앱으로 전환하면 카메라가 멈춥니다. 측정 중에는 화면을 켜 두세요 (설정 › 디스플레이 › 자동 잠금 ‘안 함’ 권장).</li>
          <li>저전력 모드에서는 프레임이 30fps 이하로 떨어질 수 있습니다. 프레임 누락이 많으면 깜빡임 유형(한 번/두 번) 판정이 불안정해집니다.</li>
          <li>TV의 ‘게임 모드’를 켜면 화면 지연이 줄어듭니다.</li>
        </ul>
      </details>
    </section>
  );
}
