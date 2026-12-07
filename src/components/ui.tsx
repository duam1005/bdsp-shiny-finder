import { useState, type ReactNode } from 'react';
import { HELP, type PageId } from '../content/help';
import { useCapture } from '../state/capture';
import { ISSUE_TEXT } from '../vision/quality';

export interface Item {
  text: ReactNode;
  done?: boolean;
}

/** The big "what to do now" box at the top of every step. */
export function ActionBox({ doNow, dont, success, tone = 'progress' }: {
  doNow: Item[];
  dont: Item[];
  success: Item[];
  tone?: 'progress' | 'ok' | 'warn' | 'bad';
}) {
  return (
    <div className={`actionbox tone-${tone}`} role="region" aria-label="지금 해야 할 행동">
      <div className="ab-sec ab-do">
        <div className="ab-h">👉 지금 해야 할 것</div>
        <ul>{doNow.map((d, i) => <li key={i}>{d.text}</li>)}</ul>
      </div>
      <div className="ab-sec ab-dont">
        <div className="ab-h">✋ 하지 말아야 할 것</div>
        <ul>{dont.map((d, i) => <li key={i}>{d.text}</li>)}</ul>
      </div>
      <div className="ab-sec ab-ok">
        <div className="ab-h">🎯 성공 기준</div>
        <ul className="checks">
          {success.map((d, i) => (
            <li key={i} className={d.done ? 'done' : ''}>
              <span className="ck" aria-hidden>{d.done ? '✅' : '⬜'}</span> {d.text}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Collapsible section ("자세히 보기"). */
export function Fold({ title, children, open = false, className = '' }: { title: ReactNode; children: ReactNode; open?: boolean; className?: string }) {
  return (
    <details className={`fold ${className}`} open={open}>
      <summary>{title}</summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}

export function HelpButton({ page }: { page: PageId }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className="helpbtn" aria-label="이 화면 도움말" onClick={() => setOpen(true)}>?</button>
      {open && <HelpSheet page={page} onClose={() => setOpen(false)} />}
    </>
  );
}

export function HelpSheet({ page, onClose }: { page: PageId; onClose: () => void }) {
  const h = HELP[page];
  const sec = (title: string, items: string[]) =>
    items.length > 0 && (
      <>
        <h3>{title}</h3>
        <ul>{items.map((t, i) => <li key={i}>{t}</li>)}</ul>
      </>
    );
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${h.title} 도움말`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2>도움말 · {h.title}</h2>
          <button className="closebtn" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        {sec('이 화면에서 하는 일', h.what)}
        {sec('왜 필요한가요?', h.why)}
        {sec('자주 하는 실수', h.mistakes)}
        {sec('실패했을 때', h.fail)}
        <button className="big primary wide-btn" onClick={onClose}>알겠어요</button>
      </div>
    </div>
  );
}

/** Red/yellow warning boxes from the live picture checks. */
export function QualityAlerts() {
  const cap = useCapture();
  const issues = cap.cameraOn && cap.eye.template ? cap.quality?.issues ?? [] : [];
  if (!issues.length && !cap.paused) return null;
  return (
    <div className="alerts" aria-live="assertive">
      {cap.paused && !issues.includes('motion') && !issues.includes('lost') && (
        <div className="alert bad"><b>⏸ 측정 일시 정지</b> 눈이 다시 보이면 자동으로 이어서 셉니다.</div>
      )}
      {issues.map((i) => (
        <div key={i} className={`alert ${ISSUE_TEXT[i].level}`}>
          <b>{ISSUE_TEXT[i].level === 'bad' ? '⛔' : '⚠️'} {ISSUE_TEXT[i].title}</b>
          <span>{ISSUE_TEXT[i].body}</span>
        </div>
      ))}
    </div>
  );
}

/** Big, plain eye-state light: open / closed / not found. */
export function EyeState() {
  const cap = useCapture();
  const s = cap.liveScore;
  const thr = cap.eye.threshold;
  if (!cap.cameraOn || !cap.eye.template || s === null) return null;
  const lost = cap.quality?.issues.includes('lost');
  const state = lost ? 'lost' : s >= thr ? 'open' : 'closed';
  const label = { open: '눈 뜸 👁️', closed: '눈 감음 (깜빡임)', lost: '눈이 안 보임' }[state];
  return <div className={`eyestate ${state}`} aria-live="polite">{label}</div>;
}

export function NextButton({ children, onClick, disabled }: { children: ReactNode; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="big primary next" disabled={disabled} onClick={onClick}>
      {children}
    </button>
  );
}
