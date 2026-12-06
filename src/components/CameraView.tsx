import { useRef, useState, type PointerEvent } from 'react';
import { useCapture } from '../state/capture';
import { useStore } from '../state/store';

/** Live camera with the eye ROI overlay. Drag on the picture to select the eye area. */
export function CameraView({ compact = false }: { compact?: boolean }) {
  const cap = useCapture();
  const { settings } = useStore();
  const wrapRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const roi = settings.roi;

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
  const closed = cap.liveScore !== null && cap.liveScore > 0.01 && cap.liveScore < settings.threshold;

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
          {!cap.cameraOn && <div className="camhint">카메라 꺼짐</div>}
        </div>
      </div>
      {cap.cameraError && <p className="error">{cap.cameraError}</p>}
    </div>
  );
}

export function ScoreGraph() {
  const cap = useCapture();
  const { settings } = useStore();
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
        일치도 <b className="mono">{cap.liveScore === null ? '—' : cap.liveScore.toFixed(3)}</b> · 기준 {settings.threshold.toFixed(2)}
        {cap.cameraOn && <> · {cap.fps.toFixed(0)} fps</>}
      </div>
    </div>
  );
}
