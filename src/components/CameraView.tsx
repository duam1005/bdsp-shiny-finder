import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { STATUS_TEXT } from '../vision/cameraController';
import { useCapture } from '../state/capture';

/** Live camera with the eye ROI overlay. Drag on the picture to select the eye area. */
export function CameraView({ compact = false }: { compact?: boolean }) {
  const cap = useCapture();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const roi = cap.eye.roi;

  const norm = (e: PointerEvent) => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) };
  };
  const onDown = (e: PointerEvent) => {
    if (cap.capture.running) return;
    (e.target as Element).setPointerCapture(e.pointerId);
    const p = norm(e);
    setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
  };
  const onMove = (e: PointerEvent) => {
    if (!drag) return;
    const p = norm(e);
    setDrag({ ...drag, x1: p.x, y1: p.y });
  };
  const onUp = () => {
    if (!drag) return;
    const x = Math.min(drag.x0, drag.x1);
    const y = Math.min(drag.y0, drag.y1);
    const w = Math.abs(drag.x1 - drag.x0);
    const h = Math.abs(drag.y1 - drag.y0);
    if (w > 0.01 && h > 0.01) cap.setRoi({ x, y, w, h });
    setDrag(null);
  };
  const box = drag
    ? { x: Math.min(drag.x0, drag.x1), y: Math.min(drag.y0, drag.y1), w: Math.abs(drag.x1 - drag.x0), h: Math.abs(drag.y1 - drag.y0) }
    : roi;
  const closed = cap.liveScore !== null && cap.liveScore > 0.01 && cap.liveScore < cap.eye.threshold;

  return (
    <div className={`camera ${compact ? 'compact' : ''}`} style={compact && !cap.cameraOn ? { display: 'none' } : undefined}>
      <div className="camwrap" ref={wrapRef}>
        <video ref={cap.attachVideo} playsInline muted autoPlay className="camvideo" />
        <div className="overlay" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}>
          {box && (
            <div
              className={`roi ${closed ? 'closed' : ''} ${drag ? 'dragging' : ''}`}
              style={{ left: `${box.x * 100}%`, top: `${box.y * 100}%`, width: `${box.w * 100}%`, height: `${box.h * 100}%` }}
            />
          )}
          {!cap.cameraOn && (
            <div className={`camhint cam-${cap.camStatus}`}>
              {cap.camStatus === 'off' ? '카메라 꺼짐 — 아래 ‘카메라 켜기’를 누르세요' : STATUS_TEXT[cap.camStatus]}
            </div>
          )}
          {cap.camStatus === 'stalled' && <div className="camhint cam-stalled">⚠️ 영상이 멈췄습니다 — 자동으로 다시 연결합니다</div>}
          {cap.cameraOn && !roi && !drag && <div className="camhint guide-hint">👆 화면에서 {cap.scene === 'room' ? '주인공' : '용식'}의 눈을 손가락으로 드래그해 네모로 감싸세요</div>}
        </div>
      </div>
      {cap.cameraOn && roi && !compact && <RoiZoom />}
    </div>
  );
}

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
