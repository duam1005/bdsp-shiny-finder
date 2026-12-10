import { useEffect, useRef, useState } from 'react';
import { useCapture } from '../state/capture';
import { useStore } from '../state/store';
import { SOURCE_INFO, baseLabel, classifySource } from '../vision/sources';
import { analyzeLatency, type Flip, type LatencyResult, type Sample } from '../vision/latency';
import { isDesktopBrowser } from '../vision/camera';

/**
 * PC mode controls next to the camera status: which video input to use (Camo / Iriun / OBS virtual camera or any
 * other camera), what actually arrives (resolution, fps, dropped and frozen frames), and the video delay.
 */

/** "영상 입력 장치" menu. `guard` asks before interrupting a running measurement. */
export function SourcePicker({ guard }: { guard: (what: string) => Promise<boolean> }) {
  const cap = useCapture();
  const { settings } = useStore();
  const forcedId = settings.camera.forcedId ?? null;
  const forcedLabel = settings.camera.forcedLabel ?? null;
  const [busy, setBusy] = useState(false);
  const vids = cap.devices;
  const named = vids.some((d) => d.label);
  const forcedListed = !forcedId || vids.some((d) => d.deviceId === forcedId);
  const choose = async (id: string | null) => {
    if (!(await guard(id ? '입력 장치 바꾸기' : '강제 지정 해제'))) return;
    setBusy(true);
    try {
      await cap.selectDevice(id);
    } finally {
      setBusy(false);
    }
  };
  const inUse = cap.camInfo.label;
  const kind = cap.source;
  return (
    <div className="sourcepicker">
      <label className="field">
        <span>📹 영상 입력 장치</span>
        <select value={forcedId ?? 'auto'} disabled={busy} onChange={(e) => void choose(e.target.value === 'auto' ? null : e.target.value)}
          aria-label="영상 입력 장치 선택">
          <option value="auto">자동 선택 (아이폰: 후면 메인 렌즈 · PC: Camo → Iriun → OBS 순)</option>
          {vids.map((d, i) => {
            const k = classifySource(d.label);
            const name = d.label ? baseLabel(d.label) : `카메라 ${i + 1}`;
            return (
              <option key={d.deviceId || i} value={d.deviceId}>
                {name}{SOURCE_INFO[k].virtual ? ` — ${SOURCE_INFO[k].name} (가상 카메라)` : ''}
              </option>
            );
          })}
          {forcedId && !forcedListed && <option value={forcedId}>(연결 안 됨) {forcedLabel ?? '직접 지정한 카메라'}</option>}
        </select>
      </label>
      <div className="row src-actions">
        <button disabled={busy} onClick={() => void cap.refreshDevices()}>🔄 목록 새로고침</button>
        {forcedId && <button disabled={busy} onClick={() => void choose(null)}>🔓 강제 지정 해제 (자동 선택으로)</button>}
      </div>
      {!named && <p className="muted small">카메라를 한 번 켜서 권한을 허용하면 장치 이름이 보입니다. Camo Studio·Iriun·OBS는 먼저 실행해 두세요.</p>}
      {forcedId && !forcedListed && named && (
        <p className="error small">직접 지정한 ‘{forcedLabel ?? forcedId}’가 지금 목록에 없습니다. 프로그램을 켜고 ‘목록 새로고침’을 누르거나 강제 지정을 해제하세요. 다른 카메라로 몰래 바꾸지 않습니다.</p>
      )}
      <p className="small src-now">
        {inUse ? <>사용 중: <b>{baseLabel(inUse)}</b> · {SOURCE_INFO[kind].name}{forcedId ? ' · 직접 지정' : ' · 자동 선택'}</> : forcedId ? <>다음에 켤 장치: <b>{forcedLabel ?? forcedId}</b> (직접 지정)</> : '자동 선택'}
      </p>
      {(SOURCE_INFO[kind].virtual || (forcedLabel && SOURCE_INFO[classifySource(forcedLabel)].virtual)) && (
        <details className="fold">
          <summary>{SOURCE_INFO[kind].name} 설정 팁</summary>
          <ul className="small">{SOURCE_INFO[kind].tips.map((t) => <li key={t}>{t}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

/** What really arrives from the input: always visible while live, so a PC user sees a bad virtual-camera link at once. */
export function FrameHealth() {
  const cap = useCapture();
  const i = cap.camInfo;
  if (cap.camStatus !== 'live' && cap.camStatus !== 'stalled') return null;
  const total = i.measuredFps * 3;
  const dropPct = total > 0 ? (i.drops / (total + i.drops)) * 100 : 0;
  const lowFps = i.measuredFps > 0 && i.measuredFps < 20;
  return (
    <dl className="framehealth small mono" aria-label="입력 영상 상태">
      <div><dt>입력 해상도</dt><dd>{i.width ? `${i.width}×${i.height}` : '–'}</dd></div>
      <div><dt>실제 FPS</dt><dd className={lowFps ? 'error-text' : ''}>{i.measuredFps ? i.measuredFps.toFixed(1) : '–'}</dd></div>
      <div><dt>장치 FPS</dt><dd>{i.reportedFps ? i.reportedFps.toFixed(0) : '–'}{i.requestedFps ? ` (요청 ${i.requestedFps})` : ''}</dd></div>
      <div><dt>프레임 누락</dt><dd className={dropPct > 10 ? 'error-text' : dropPct > 3 ? 'warn-text' : ''}>{i.drops} ({dropPct.toFixed(1)}%)</dd></div>
      {i.browserDrops !== null && i.browserDrops !== undefined && <div><dt>브라우저 버림</dt><dd>{i.browserDrops}</dd></div>}
      <div><dt>같은 프레임</dt><dd>{((i.dupeRate ?? 0) * 100).toFixed(0)}%</dd></div>
      <div><dt>영상 멈춤</dt><dd className={i.still || cap.camStatus === 'stalled' ? 'error-text' : 'ok-text'}>{cap.camStatus === 'stalled' ? '프레임 끊김' : i.still ? '정지 화면' : '없음'}</dd></div>
    </dl>
  );
}

/** Manual video delay for the source in use (± buttons), plus the screen-flash test. */
export function LatencyControl() {
  const cap = useCapture();
  const { settings } = useStore();
  const [test, setTest] = useState(false);
  const measuring = cap.capture.running;
  const v = cap.latencyMs;
  const name = SOURCE_INFO[cap.source].name;
  const bump = (d: number) => cap.setLatency(v + d);
  return (
    <div className="latency">
      <div className="lat-head">
        <b>⏱ 영상 지연 보정</b> <span className="muted small">({name}{cap.latencyIsCustom ? ' 전용 값' : ` · 일반 값 ${settings.cameraLatencyMs}ms 사용 중`})</span>
      </div>
      <div className="lat-row">
        <button disabled={measuring} onClick={() => bump(-10)}>−10</button>
        <button disabled={measuring} onClick={() => bump(-1)}>−1</button>
        <label className="lat-input">
          <input type="number" inputMode="numeric" value={v} disabled={measuring} aria-label="영상 지연 (ms)"
            onChange={(e) => cap.setLatency(Number(e.target.value) || 0)} /> ms
        </label>
        <button disabled={measuring} onClick={() => bump(1)}>+1</button>
        <button disabled={measuring} onClick={() => bump(10)}>+10</button>
      </div>
      <div className="row">
        {cap.latencyIsCustom && <button disabled={measuring} onClick={() => cap.setLatency(null)}>일반 값으로 되돌리기</button>}
        {isDesktopBrowser() && <button disabled={measuring || cap.camStatus !== 'live'} onClick={() => setTest(true)}>🔦 화면 깜빡임으로 지연 측정</button>}
      </div>
      <p className="muted small">
        TV 화면이 아이폰 → {SOURCE_INFO[cap.source].virtual ? `${name} → ` : ''}이 앱에 도착하기까지 걸리는 시간입니다. 관측한 깜빡임 시각에서 빼서 타이밍 기준 시각을 맞춥니다.
        깜빡임 ‘간격’으로 하는 시드 계산·다시 찾기에는 영향이 거의 없습니다. 입력 장치마다 따로 저장되며, 측정 중에는 바꿀 수 없습니다.
      </p>
      {test && <LatencyTest onClose={() => setTest(false)} />}
    </div>
  );
}

const FLIPS = 14;
const FLIP_MS = 700;

/** Full-screen black/white flashing while the phone films the PC monitor; measures the loopback delay. */
export function LatencyTest({ onClose }: { onClose: () => void }) {
  const cap = useCapture();
  const [phase, setPhase] = useState<'intro' | 'run' | 'done'>('intro');
  const [white, setWhite] = useState(false);
  const [n, setN] = useState(0);
  const [res, setRes] = useState<LatencyResult | null>(null);
  const flips = useRef<Flip[]>([]);
  const samples = useRef<Sample[]>([]);

  const subscribe = cap.subscribeContent; // stable; the context object itself changes on every frame update
  useEffect(() => {
    if (phase !== 'run') return;
    flips.current = [];
    samples.current = [];
    const unsub = subscribe((time, mean) => samples.current.push({ time, mean }));
    let raf = 0;
    let count = 0;
    let next = performance.now() + 1200; // black for a moment first: let the camera exposure settle
    let colour = false;
    const tick = (ts: number) => {
      if (ts >= next) {
        colour = !colour;
        count++;
        setWhite(colour);
        setN(count);
        // React paints this colour in the frame that follows this callback
        flips.current.push({ time: ts, white: colour });
        next = ts + FLIP_MS;
      }
      if (count < FLIPS) raf = requestAnimationFrame(tick);
      else
        setTimeout(() => {
          unsub();
          setRes(analyzeLatency(flips.current, samples.current));
          setPhase('done');
        }, FLIP_MS);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      unsub();
    };
  }, [phase, subscribe]);

  if (phase === 'run') {
    return (
      <div className={`flashtest ${white ? 'white' : 'black'}`} role="dialog" aria-label="지연 측정 중">
        <div className="flashinfo">지연 측정 중 {n}/{FLIPS} — 아이폰 카메라를 이 화면에 향한 채 기다리세요</div>
      </div>
    );
  }
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-label="영상 지연 측정">
      <div className="modal">
        <h3>🔦 화면 깜빡임으로 영상 지연 측정</h3>
        {phase === 'intro' && (
          <>
            <ol className="small">
              <li>아이폰 카메라가 <b>이 PC 모니터</b>를 비추게 잠깐 돌려 주세요 (화면이 영상의 절반 이상을 차지하도록).</li>
              <li>‘측정 시작’을 누르면 화면이 약 10초 동안 검정/흰색으로 깜빡입니다. 빛에 민감하면 하지 마세요.</li>
              <li>끝나면 아이폰을 다시 TV로 돌리고, <b>눈 네모가 맞는지 다시 확인</b>하세요 (어긋났으면 다시 그리기).</li>
            </ol>
            <p className="muted small">모니터 → 아이폰 → 가상 카메라 → 브라우저 전체 지연을 잽니다. TV(게임 모드)와 PC 모니터의 지연 차이는 포함되지 않으므로 참고용 시작값이며, 5단계 결과 보정으로 마저 맞춥니다.</p>
            <div className="row">
              <button className="big primary" onClick={() => setPhase('run')}>측정 시작</button>
              <button className="big" onClick={onClose}>닫기</button>
            </div>
          </>
        )}
        {phase === 'done' && res && (
          <>
            {res.ok ? (
              <p>
                측정된 지연 <b className="mono">{res.delayMs} ms</b> <span className="muted small">(흔들림 ±{Math.round(res.spreadMs / 2)}ms · {res.seen}/{res.flips}회 감지 · 밝기 차 {res.contrast.toFixed(0)})</span>
              </p>
            ) : (
              <p className="error">{res.reason}</p>
            )}
            {res.ok && res.spreadMs > 50 && <p className="warn-text small">지연이 많이 흔들립니다({res.spreadMs}ms). Wi-Fi 대신 USB 연결을 쓰면 안정적입니다.</p>}
            <div className="row">
              {res.ok && (
                <button className="big primary" onClick={() => { cap.setLatency(res.delayMs); onClose(); }}>
                  {res.delayMs}ms를 {SOURCE_INFO[cap.source].name} 지연으로 적용
                </button>
              )}
              <button className="big" onClick={() => { setRes(null); setPhase('run'); }}>다시 측정</button>
              <button className="big" onClick={onClose}>닫기</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
