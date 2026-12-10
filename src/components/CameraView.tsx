import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { STATUS_TEXT } from '../vision/cameraController';
import { useCapture } from '../state/capture';
import { useStore } from '../state/store';
import { isDesktopBrowser } from '../vision/camera';
import { ZOOM_STEPS, zoomTransform } from '../lib/zoom';

/** Live camera with the eye ROI overlay. Drag on the picture to select the eye area. Zoom/pan for small eyes. */
export function CameraView({ compact = false }: { compact?: boolean }) {
  const cap = useCapture();
  const { settings, setSettings } = useStore();
  const stageRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [panMode, setPanMode] = useState(false);
  const pan = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const roi = cap.eye.roi;
  const desktop = isDesktopBrowser();

  const norm = (e: PointerEvent) => {
    // the stage is the transformed (zoomed) element: its on-screen box maps straight to normalized video coordinates
    const r = stageRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const panning = (e: PointerEvent) => zoom > 1 && (panMode || e.shiftKey || e.button === 1);
  const onDown = (e: PointerEvent) => {
    if (panning(e)) {
      (e.target as Element).setPointerCapture(e.pointerId);
      pan.current = { x: e.clientX, y: e.clientY, cx: center.x, cy: center.y };
      return;
    }
    if (cap.capture.running) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = norm(e);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const onMove = (e: PointerEvent) => {
    if (pan.current) {
      const r = stageRef.current!.getBoundingClientRect();
      const c = pan.current;
      setCenter({ x: clamp01(c.cx - (e.clientX - c.x) / r.width), y: clamp01(c.cy - (e.clientY - c.y) / r.height) });
      return;
    }
    if (!drag) return;
    const p = norm(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const onUp = () => {
    if (pan.current) {
      pan.current = null;
      return;
    }
    if (!drag) return;
    const x = Math.min(drag.x0, drag.x1);
    const y = Math.min(drag.y0, drag.y1);
    const w = Math.abs(drag.x1 - drag.x0);
    const h = Math.abs(drag.y1 - drag.y0);
    // when zoomed in, small boxes are fine: the minimum is relative to what is visible
    const min = 0.01 / zoom;
    if (w > min && h > min) cap.setRoi({ x, y, w, h });
    setDrag(null);
  };
  const toRoi = () => {
    if (roi) setCenter({ x: roi.x + roi.w / 2, y: roi.y + roi.h / 2 });
  };
  const step = (dir: 1 | -1) => {
    const i = ZOOM_STEPS.indexOf(zoom);
    const n = ZOOM_STEPS[Math.max(0, Math.min(ZOOM_STEPS.length - 1, (i < 0 ? 0 : i) + dir))];
    if (zoom === 1 && n > 1 && roi) toRoi();
    setZoom(n);
  };
  const nudge = (dx: number, dy: number) => setCenter((c) => ({ x: clamp01(c.x + dx / zoom), y: clamp01(c.y + dy / zoom) }));
  const box = drag
    ? { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) }
    : roi;
  const closed = cap.liveScore !== null && cap.liveScore > 0.01 && cap.liveScore < cap.eye.threshold;
  const { tx, ty } = zoomTransform(zoom, center.x, center.y);

  return (
    <div className={`camera ${compact ? 'compact' : ''}`} style={compact && !cap.cameraOn ? { display: 'none' } : undefined}>
      <div className={`camwrap ${zoom > 1 ? 'zoomed' : ''} ${panMode && zoom > 1 ? 'panmode' : ''}`}>
        <div className="camstage" ref={stageRef}
          style={zoom > 1 ? { transform: `translate(${tx}%, ${ty}%) scale(${zoom})` } : undefined}>
          <video ref={cap.attachVideo} playsInline muted autoPlay className="camvideo" />
          <div className="overlay" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
            onAuxClick={(e) => e.preventDefault()}>
            {box && (
              <div
                className={`roi ${closed ? 'closed' : ''} ${drag ? 'dragging' : ''}`}
                style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%`, borderWidth: `${3 / zoom}px` }}
              />
            )}
          </div>
        </div>
        {!cap.cameraOn && (
          <div className={`camhint cam-${cap.camStatus}`}>
            {cap.camStatus === 'off' ? '카메라 꺼짐 — 아래 ‘카메라 켜기’를 누르세요' : STATUS_TEXT[cap.camStatus]}
          </div>
        )}
        {cap.camStatus === 'stalled' && <div className="camhint cam-stalled">⚠️ 영상이 멈췄습니다 — 자동으로 다시 연결합니다</div>}
        {cap.camStatus === 'live' && cap.camInfo.still && (
          <div className="camhint cam-still">⚠️ 정지 화면 — 프레임은 오지만 그림이 바뀌지 않습니다. 아이폰 앱·가상 카메라 연결을 확인하세요</div>
        )}
        {cap.cameraOn && !roi && !drag && zoom === 1 && <div className="camhint guide-hint">👆 화면에서 {cap.scene === 'room' ? '주인공' : '용식'}의 눈을 {desktop ? '마우스로' : '손가락으로'} 드래그해 네모로 감싸세요{desktop ? ' (눈이 작으면 아래 ＋로 확대한 뒤 그리세요)' : ''}</div>}
        {zoom > 1 && <div className="zoombadge mono" aria-hidden>{zoom}×</div>}
      </div>
      {cap.cameraOn && !compact && (
        <div className="zoombar" role="toolbar" aria-label="미리보기 확대">
          <button onClick={() => step(-1)} disabled={zoom <= 1} aria-label="축소">－</button>
          <span className="mono zoomlevel">미리보기 {zoom}×</span>
          <button onClick={() => step(1)} disabled={zoom >= ZOOM_STEPS[ZOOM_STEPS.length - 1]} aria-label="확대">＋</button>
          {zoom > 1 && <button onClick={() => { setZoom(1); setCenter({ x: 0.5, y: 0.5 }); }}>1×</button>}
          {zoom > 1 && roi && <button onClick={toRoi}>👁 눈 네모로</button>}
          {zoom > 1 && (
            <button className={panMode ? 'on' : ''} aria-pressed={panMode} onClick={() => setPanMode(!panMode)}>
              {panMode ? '✋ 이동 중 (끄면 네모 그리기)' : '✋ 화면 이동'}
            </button>
          )}
          {zoom > 1 && (
            <span className="panpad">
              <button onClick={() => nudge(-0.15, 0)} aria-label="왼쪽으로">◀</button>
              <button onClick={() => nudge(0, -0.15)} aria-label="위로">▲</button>
              <button onClick={() => nudge(0, 0.15)} aria-label="아래로">▼</button>
              <button onClick={() => nudge(0.15, 0)} aria-label="오른쪽으로">▶</button>
            </span>
          )}
          {desktop && (
            <button className={settings.wideLayout ? 'on' : ''} aria-pressed={settings.wideLayout} onClick={() => setSettings({ wideLayout: !settings.wideLayout })}>
              ↔ {settings.wideLayout ? '넓은 화면 켬' : '넓은 화면'}
            </button>
          )}
        </div>
      )}
      {cap.cameraOn && zoom > 1 && !compact && (
        <p className="muted small zoomnote">확대는 보기만 바꿉니다. 분석은 항상 원본 영상 전체 해상도로 합니다.{desktop ? ' Shift+드래그 또는 휠 버튼 드래그로도 화면을 옮길 수 있습니다.' : ''}</p>
      )}
      {cap.cameraOn && roi && !compact && <RoiZoom />}
    </div>
  );
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

export function ScoreGraph() {
  const cap = useCapture();
  const settings = { threshold: cap.eye.threshold };
  const h = cap.scoreHistory;
  const W = 300;
  const H = 60;
  const y = (s: number) => H - Math.max(0, Math.min(1, s)) * H;
  const pts = h.map((s, i) => `${(i / Math.max(1, h.length - 1)) * W},${y(s)}`).join(' ');
  return (
    <div className="scoregraph">
      <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-label="눈 일치도 그래프">
        <line x1="0" x2={W} y1={y(settings.threshold)} y2={y(settings.threshold)} className="thr" />
        <polyline points={pts} className="line" />
      </svg>
      <div className="scoreline">
        눈 일치도 <b className="mono">{cap.liveScore === null ? '—' : cap.liveScore.toFixed(3)}</b> · 기준 {settings.threshold.toFixed(2)}
        {cap.cameraOn && <> · 초당 {cap.fps.toFixed(0)}프레임</>}
      </div>
    </div>
  );
}

/** Enlarged eye box: what the detector actually sees, with the matched template position. */
export function RoiZoom() {
  const cap = useCapture();
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const t = setInterval(() => {
      const c = ref.current;
      const z = cap.zoom();
      if (!c || !z.gray) return;
      const g = z.gray;
      if (c.width !== g.w || c.height !== g.h) {
        c.width = g.w;
        c.height = g.h;
      }
      const ctx = c.getContext('2d');
      if (!ctx) return;
      const img = ctx.createImageData(g.w, g.h);
      for (let i = 0; i < g.data.length; i++) {
        const v = g.data[i];
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = v;
        img.data[i * 4 + 3] = 255;
      }
      ctx.putImageData(img, 0, 0);
      if (z.tw) {
        ctx.strokeStyle = z.score >= cap.eye.threshold ? '#2ecc71' : '#ff5252';
        ctx.lineWidth = 1;
        ctx.strokeRect(z.x + 0.5, z.y + 0.5, z.tw - 1, z.th - 1);
      }
    }, 150);
    return () => clearInterval(t);
  }, [cap]);
  return (
    <div className="roizoom">
      <canvas ref={ref} aria-label="눈 영역 확대" />
      <span className="small muted">눈 영역 확대 — 초록 네모: 눈 뜸으로 인식, 빨강: 눈 감음/못 찾음</span>
    </div>
  );
}
