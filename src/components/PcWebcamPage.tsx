import { useEffect, useState } from 'react';
import { useCapture } from '../state/capture';
import { useNav } from '../state/nav';
import { useStore } from '../state/store';
import { SOURCE_INFO, baseLabel, classifySource, compatChecks, detectPlatform, type CompatCheck, type Features, type SourceKind } from '../vision/sources';

/** Read what this browser offers (the pure check logic is in sources.ts). */
async function readFeatures(devices: Features['devices']): Promise<Features> {
  let cameraPermission = 'unknown';
  try {
    const st = await navigator.permissions?.query({ name: 'camera' as PermissionName });
    if (st) cameraPermission = st.state;
  } catch {
    /* Safari / Firefox: camera is not a queryable permission */
  }
  const trackStats = typeof MediaStreamTrack !== 'undefined' && 'stats' in MediaStreamTrack.prototype;
  let moduleWorker = false;
  try {
    // a module worker throws synchronously in browsers that only know classic workers
    let supports = false;
    const opts = { get type() { supports = true; return 'module' as const; } };
    new Worker('data:,', opts).terminate();
    moduleWorker = supports;
  } catch {
    moduleWorker = false;
  }
  return {
    secure: window.isSecureContext,
    getUserMedia: !!navigator.mediaDevices?.getUserMedia,
    enumerateDevices: !!navigator.mediaDevices?.enumerateDevices,
    rvfc: 'requestVideoFrameCallback' in HTMLVideoElement.prototype,
    moduleWorker,
    wakeLock: 'wakeLock' in navigator,
    playbackQuality: 'getVideoPlaybackQuality' in HTMLVideoElement.prototype,
    trackStats,
    audio: typeof AudioContext !== 'undefined' || 'webkitAudioContext' in window,
    cameraPermission,
    devices,
  };
}

const ICON = { ok: '✅', warn: '⚠️', fail: '❌' };

export function CompatPanel() {
  const cap = useCapture();
  const [checks, setChecks] = useState<CompatCheck[] | null>(null);
  const nav = navigator as Navigator & { userAgentData?: Parameters<typeof detectPlatform>[1] };
  const pl = detectPlatform(navigator.userAgent, nav.userAgentData, navigator.maxTouchPoints);
  const run = async () => setChecks(compatChecks(pl, await readFeatures(cap.devices)));
  useEffect(() => {
    void run();
    // re-check when devices change (virtual camera started) or the camera permission was given
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cap.devices, cap.camStatus]);
  return (
    <div className="card">
      <h3>🔍 호환성 점검 (이 브라우저)</h3>
      {!checks ? <p className="muted">확인 중…</p> : (
        <ul className="compat">
          {checks.map((c) => (
            <li key={c.id} className={`cc-${c.status}`} data-check={c.id} data-status={c.status}>
              <span aria-hidden>{ICON[c.status]}</span> <b>{c.label}</b> <span className="small">{c.detail}</span>
            </li>
          ))}
        </ul>
      )}
      <div className="row">
        <button onClick={() => void cap.refreshDevices().then(run)}>🔄 다시 점검</button>
      </div>
      <p className="muted small">
        이 점검은 브라우저가 기능을 ‘가지고 있는지’만 봅니다. 실제 영상 품질(해상도·FPS·프레임 누락·정지 화면)은 2단계 카메라 화면의 상태 표시에서 실시간으로 확인하세요.
      </p>
    </div>
  );
}

const SETUP: { kind: SourceKind; steps: string[] }[] = [
  {
    kind: 'camo',
    steps: [
      '아이폰: App Store에서 Camo 설치 · PC: Camo Studio 설치',
      'USB 케이블로 연결(권장)하고 두 앱을 실행 → Camo Studio에 아이폰 영상이 보이는지 확인',
      'Camo Studio에서 후면 카메라, 해상도·fps(가능하면 1080p·60), 초점·노출 고정을 설정',
      '이 앱 2단계 › 영상 입력 장치에서 ‘Camo’를 고름',
    ],
  },
  {
    kind: 'iriun',
    steps: [
      '아이폰과 PC에 Iriun Webcam 설치',
      '같은 Wi-Fi(5GHz 권장) 또는 USB로 연결하고 두 앱 실행 — 아이폰 앱 화면을 켜 둔 채로',
      'PC의 Iriun 창에서 해상도 선택',
      '이 앱 2단계 › 영상 입력 장치에서 ‘Iriun Webcam’을 고름',
    ],
  },
  {
    kind: 'obs',
    steps: [
      'OBS Studio(28 이상은 가상 카메라 내장)에 아이폰 영상을 소스로 추가 (예: Camo·Iriun 장치, 또는 다른 캡처 소스)',
      '설정 › 비디오에서 출력 해상도·FPS(60 권장) 지정, 지연을 늘리는 필터는 끔',
      '‘가상 카메라 시작’ 클릭 (안 하면 정지 화면이 들어옴)',
      '이 앱 2단계 › 영상 입력 장치에서 ‘OBS Virtual Camera’를 고름',
    ],
  },
];

/** "🖥 PC 웹캠" page: how the iPhone-as-webcam setup works, per-program setup, compatibility and devices. */
export function PcWebcamPage() {
  const cap = useCapture();
  const { settings } = useStore();
  const { go } = useNav();
  const delays = Object.entries(settings.videoDelayMs ?? {}) as [SourceKind, number][];
  return (
    <section>
      <h2>🖥 PC 웹캠 모드 — 아이폰을 Windows PC의 가상 웹캠으로</h2>
      <div className="card">
        <p><b>아이폰은 촬영만, 계산은 PC가 합니다.</b></p>
        <ul className="small">
          <li>📱 아이폰: TV 화면을 찍어 Camo·Iriun·OBS로 PC에 보냅니다 (이 웹앱을 아이폰에서 열 필요 없음).</li>
          <li>💻 PC(Windows Chrome/Edge): 이 웹앱을 열어 눈 깜빡임 분석, 시드 계산, 다시 찾기, 카운트다운·알림음을 모두 처리합니다. 서버로 영상을 보내지 않습니다.</li>
          <li>기존 5단계 흐름(준비 → 눈 분석 → 다시 찾기 → 카운트다운 → 결과 입력)과 계산 엔진은 그대로입니다.</li>
        </ul>
        <div className="row">
          <button className="big primary" onClick={() => go('eye')}>2단계로 가서 카메라 켜기</button>
        </div>
      </div>

      <CompatPanel />

      <div className="card">
        <h3>📹 지금 보이는 영상 입력 장치</h3>
        {cap.devices.length === 0 ? <p className="muted">아직 목록이 없습니다. 2단계에서 카메라를 한 번 켜 권한을 허용하세요.</p> : (
          <ul className="small">
            {cap.devices.map((d, i) => {
              const k = classifySource(d.label);
              return (
                <li key={d.deviceId || i}>
                  {d.label ? baseLabel(d.label) : `카메라 ${i + 1} (이름은 권한 허용 후 표시)`} — {SOURCE_INFO[k].name}
                  {settings.camera.forcedId === d.deviceId && <b> · 직접 지정됨</b>}
                </li>
              );
            })}
          </ul>
        )}
        <p className="muted small">입력 장치 선택·강제 지정 해제는 2단계/3단계 카메라 상태 상자에서 합니다 (측정 중에는 확인을 거칩니다).</p>
      </div>

      <div className="card">
        <h3>⚙️ 프로그램별 준비</h3>
        {SETUP.map((s) => (
          <details className="fold" key={s.kind}>
            <summary>{SOURCE_INFO[s.kind].name}</summary>
            <ol className="small">{s.steps.map((t) => <li key={t}>{t}</li>)}</ol>
            <ul className="small muted">{SOURCE_INFO[s.kind].tips.map((t) => <li key={t}>{t}</li>)}</ul>
          </details>
        ))}
        <p className="muted small">프로그램 화면·메뉴 이름은 버전에 따라 다를 수 있습니다. 이 프로젝트는 위 프로그램들을 실제 아이폰·Windows PC로 검증하지 못했습니다 (README 검증 현황 참고).</p>
      </div>

      <div className="card">
        <h3>⏱ 입력 장치별 영상 지연</h3>
        <p className="small">일반 값(아이폰 단독): <b className="mono">{settings.cameraLatencyMs} ms</b></p>
        {delays.length ? (
          <ul className="small mono">{delays.map(([k, v]) => <li key={k}>{SOURCE_INFO[k]?.name ?? k}: {v} ms</li>)}</ul>
        ) : <p className="muted small">아직 따로 저장한 값이 없습니다. 2단계 카메라 상태 상자의 ‘영상 지연 보정’에서 맞추거나 ‘화면 깜빡임으로 지연 측정’을 하세요.</p>}
      </div>

      <div className="card">
        <h3>✅ PC 모드 체크리스트</h3>
        <ul className="small">
          <li>아이폰을 거치대에 고정, 충전 케이블 연결, 자동 잠금 끄기 (가상 카메라 앱이 화면에 켜져 있어야 하는 경우가 많습니다)</li>
          <li>PC: Windows 전원 설정에서 화면 끄기·절전 ‘안 함’, 이 탭을 최소화하거나 다른 탭으로 가리지 않기 (브라우저가 영상 처리를 늦출 수 있음)</li>
          <li>카운트다운 알림음은 PC 스피커로 나옵니다 — 볼륨 확인</li>
          <li>측정 전 ‘실제 FPS’가 25 이상, ‘프레임 누락’이 3% 미만, ‘영상 멈춤: 없음’인지 확인</li>
        </ul>
      </div>
    </section>
  );
}
