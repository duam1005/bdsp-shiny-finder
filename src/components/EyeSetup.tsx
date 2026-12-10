import { useCapture } from '../state/capture';
import { useStore } from '../state/store';
import { ScoreGraph } from './CameraView';
import { EyeState, Fold } from './ui';
import { CameraStatus } from './CameraStatus';

/** Camera on → draw the eye box → save the reference image. Used in steps 2 (room) and 3 (lake). */
export function EyeSetup({ who }: { who: string }) {
  const cap = useCapture();
  const { settings } = useStore();
  const adv = settings.mode === 'advanced';
  const eye = cap.eye;
  const steps = [
    { done: cap.cameraOn, text: '카메라 켜기' },
    { done: !!eye.roi, text: `${who} 눈을 네모로 감싸기` },
    { done: !!eye.template, text: '눈 뜬 순간 기준 이미지 저장' },
  ];
  return (
    <div className="card eyesetup">
      <ol className="substeps">
        {steps.map((s, i) => (
          <li key={i} className={s.done ? 'done' : steps.slice(0, i).every((p) => p.done) ? 'now' : ''}>
            <span className="num">{s.done ? '✓' : i + 1}</span> {s.text}
          </li>
        ))}
      </ol>
      <CameraStatus />
      <div className="row">
        <button className={`big ${eye.roi && !eye.template ? 'primary' : ''}`} disabled={!cap.cameraOn || !eye.roi || cap.capture.running}
          onClick={() => cap.captureTemplate()}>
          {eye.template ? '기준 이미지 다시 저장' : '눈 기준 이미지 저장'}
        </button>
      </div>
      {eye.roi && !eye.template && <p className="hint">💡 {who}가 <b>눈을 뜨고 있을 때</b> 저장을 누르세요. 깜빡이는 순간에 누르면 다시 저장하세요.</p>}
      <EyeState />
      {eye.template && (
        <p className="hint">
          확인: 평소에 <b className="ok-text">‘눈 뜸’</b>, 깜빡이는 순간에만 잠깐 <b className="warn-text">‘눈 감음’</b>이 보이면 정상입니다.
          계속 ‘눈 감음’이면 네모를 다시 그리거나 기준 이미지를 다시 저장하세요.
        </p>
      )}
      <Fold title="잘 안 될 때: 판정 기준 조절 · 그래프 보기" open={adv}>
        <ScoreGraph />
        <label className="field">
          깜빡임 판정 기준 <b className="mono">{eye.threshold.toFixed(2)}</b>
          <span className="muted small"> — 눈 일치도가 이 값보다 낮으면 ‘감음’. 눈을 떠도 자주 ‘감음’이 뜨면 낮추고, 깜빡여도 반응이 없으면 높이세요.</span>
          <input type="range" min={0.3} max={0.99} step={0.01} value={eye.threshold} disabled={cap.capture.running}
            onChange={(e) => cap.setThreshold(Number(e.target.value))} />
        </label>
        {cap.trackInfo && <p className="muted small">카메라: {cap.trackInfo}</p>}
        <p className="muted small">눈 영역 자동 추적: 눈을 뜬 상태가 30프레임 이어질 때마다 눈이 네모 가운데에서 벗어난 만큼 네모를 따라 옮깁니다(최대 15%). 깜빡임 중에는 움직이지 않습니다.</p>
      </Fold>
      <Fold title="카메라 사용 팁">
        <ul>
          <li>PC에서 아이폰을 Camo·Iriun·OBS 가상 웹캠으로 쓰는 경우: 위 ‘영상 입력 장치’에서 장치를 고르고, 메뉴의 ‘🖥 PC 웹캠’ 페이지에서 준비 방법과 호환성 점검을 확인하세요.</li>
          <li>카메라는 https 주소에서만 켜집니다. 권한을 거부했다면 설정 › Safari › 카메라에서 ‘허용’으로 바꾼 뒤 ‘카메라 다시 연결’을 누르세요.</li>
          <li>앱이 알아서 후면 메인(광각) 렌즈, 1080p·60fps를 먼저 요청하고, 60fps가 불안정하면 30fps로 바꿉니다. 초점·노출 고정은 기기가 지원할 때만 적용합니다.</li>
          <li>영상이 2초 넘게 멈추면 자동으로 다시 연결합니다(최대 3번). 측정 중에 끊기면 그 측정은 다시 해야 합니다.</li>
          <li>측정 중에는 휴대폰을 돌리지 마세요. 가로/세로가 바뀌면 눈 영역이 어긋납니다.</li>
          <li>네모는 눈보다 조금만 크게. 머리카락이나 배경이 많이 들어가면 정확도가 떨어집니다.</li>
          <li>TV의 ‘게임 모드’를 켜면 화면 지연이 줄어듭니다. 화면에 빛이 반사되지 않게 각도를 조절하세요.</li>
          <li>저전력 모드에서는 프레임이 줄어 ‘두 번 깜빡임’ 판정이 불안정해집니다.</li>
        </ul>
      </Fold>
    </div>
  );
}
