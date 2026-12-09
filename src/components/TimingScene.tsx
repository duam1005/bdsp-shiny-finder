import { useEffect, useState } from 'react';
import type { ChangeEvent } from 'react';
import { BOXES, ROLE_BADGE, STEP, conflictingBoxes, imageKey, lineKey, type StepId } from '../content/timingScenes';

function readSaved(key: string) {
  try {
    return localStorage.getItem(key) || '';
  } catch {
    return '';
  }
}

/**
 * v1 (previous release) stored photos per guide moment. Only unambiguous ones move:
 * the lake measurement photo is the same screen as the 1st-A box, and the starter confirmation stays the briefcase.
 * The old "1차 A"/"2차 A" slots were described differently before (2nd A was wrongly tied to the Starly scene),
 * so they are dropped instead of being guessed into a box.
 */
export function migrateTimingImages(): boolean {
  let dropped = false;
  try {
    const keys = Object.keys(localStorage).filter((k) => k.startsWith('bdsp-timing-image-v1-') || k.startsWith('bdsp-timing-line-v1-'));
    for (const k of keys) {
      const v = localStorage.getItem(k) || '';
      const kind = k.includes('-image-') ? 'image' : 'line';
      const rest = k.replace(/^bdsp-timing-(image|line)-v1-/, '');
      let to: string | null = null;
      if (rest === 'measure') to = `bdsp-box-${kind}-v2-lakeBox`;
      else if (rest.startsWith('final-')) to = `bdsp-box-${kind}-v2-briefcase-${rest.slice(6)}`;
      if (to && v && !localStorage.getItem(to)) localStorage.setItem(to, v);
      if (!to && v) dropped = true;
      localStorage.removeItem(k);
    }
    if (dropped) localStorage.setItem('bdsp-box-migrate-note', '1');
  } catch {
    /* storage unavailable */
  }
  return dropped;
}

/**
 * One moment of the starter sequence: role badge, the user's own Switch capture of that screen (or a clear
 * "not registered" box — never a drawn or generated game screen), the Korean line the user wrote down,
 * the English line from Project_Xs for reference, what to do, and what is still unverified.
 */
export function TimingScene({ step, starter = '모부기', editable = false, compact = false }: { step: StepId; starter?: string; editable?: boolean; compact?: boolean }) {
  const s = STEP[step];
  const box = BOXES[s.box];
  const key = imageKey(s.box, starter);
  const lkey = lineKey(s.box, starter);
  const [saved, setSaved] = useState(() => readSaved(key));
  const [line, setLine] = useState(() => readSaved(lkey));
  const [broken, setBroken] = useState(false);
  const [message, setMessage] = useState('');
  useEffect(() => {
    setSaved(readSaved(key));
    setLine(readSaved(lkey));
    setBroken(false);
    setMessage('');
  }, [key, lkey]);
  // keep several cards showing the same box in sync (same screen, different moment)
  useEffect(() => {
    const on = () => {
      setSaved(readSaved(key));
      setLine(readSaved(lkey));
    };
    window.addEventListener('bdsp-box-changed', on);
    return () => window.removeEventListener('bdsp-box-changed', on);
  }, [key, lkey]);
  const badge = ROLE_BADGE[s.role];
  const changed = () => window.dispatchEvent(new Event('bdsp-box-changed'));

  const upload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const url = URL.createObjectURL(file);
      try {
        const img = new Image();
        img.src = url;
        await img.decode();
        const canvas = document.createElement('canvas');
        const scale = Math.min(1, 960 / img.width, 960 / img.height);
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const data = canvas.toDataURL('image/jpeg', 0.8);
        const clash = conflictingBoxes(data, s.box, starter, readSaved);
        if (clash.length && !window.confirm(`같은 사진이 이미 「${clash.map((c) => BOXES[c].label).join(', ')}」에 있습니다. 서로 다른 화면입니다. 그래도 「${box.label}」에 저장할까요?`)) {
          setMessage('저장하지 않았습니다. 이 화면에 맞는 사진을 고르세요.');
          return;
        }
        localStorage.setItem(key, data);
        setSaved(data);
        setBroken(false);
        setMessage('내 게임 캡처를 이 기기에 저장했습니다.');
        changed();
      } finally {
        URL.revokeObjectURL(url);
      }
    } catch {
      setMessage('사진을 저장할 수 없습니다. JPG 또는 PNG를 선택하거나 저장 공간을 확인하세요.');
    }
    e.target.value = '';
  };

  return (
    <figure className={`card timing-scene role-${s.role} ${compact ? 'compact' : ''}`} data-step={s.id} data-box={s.box}>
      <div className="ts-head">
        <b>{s.title}</b>
        <span className="small muted">화면: {box.label}</span>
      </div>
      <div className={`scene-role tone-${badge.tone}`} role="note">{badge.text}</div>
      {saved && !broken ? (
        <img src={saved} onError={() => setBroken(true)} alt={`${box.label} — 내가 등록한 게임 캡처`} className="ts-photo" />
      ) : (
        <div className="ts-nophoto" role="img" aria-label="실제 게임 화면 미등록">
          <b>📷 실제 게임 화면 미등록</b>
          <span>{box.hint}</span>
          <span className="small">확인된 실제 캡처가 없어 그림을 대신 넣지 않았습니다. {editable ? '아래에서 내 스위치 캡처를 등록하세요.' : '‘A 버튼 타이밍’ 페이지에서 내 스위치 캡처를 등록할 수 있습니다.'}</span>
        </div>
      )}
      <figcaption className="small muted">{saved && !broken ? '내가 등록한 게임 캡처 (화면이 맞는지 직접 확인하세요)' : '미검증 · 실제 화면 없음'}</figcaption>
      <div className="scene-line">
        <span className="small muted">한국어 대사</span>
        <p>{line ? `“${line}”` : <span className="muted">미검증 — 한국어 정식판 대사를 확인할 출처가 없어 비워 두었습니다{editable ? '. 내 화면을 보고 아래에 적어 두세요.' : '.'}</span>}</p>
        {s.enLine && <p className="small muted">참고 (Project_Xs 영문판): {s.enLine}</p>}
      </div>
      <p className="ts-action"><b>👉 {s.action}</b></p>
      {!compact && <p className="small warn-text">실제 스위치 미검증: {s.unverified}</p>}
      {editable && (
        <div className="ts-edit">
          <label>
            내 화면의 한국어 대사
            <input type="text" value={line} maxLength={80} placeholder="대사 창에 보이는 문장을 그대로"
              onChange={(e) => {
                const v = e.target.value;
                setLine(v);
                try {
                  if (v) localStorage.setItem(lkey, v);
                  else localStorage.removeItem(lkey);
                } catch {
                  /* storage full */
                }
                changed();
              }} />
          </label>
          <label>
            내 게임 캡처 등록 <input type="file" accept="image/jpeg,image/png,image/webp" onChange={upload} />
          </label>
          {saved && (
            <button type="button" onClick={() => {
              try {
                localStorage.removeItem(key);
                setSaved('');
                setBroken(false);
                setMessage('등록한 사진을 제거했습니다.');
                changed();
              } catch {
                setMessage('사진 삭제 실패');
              }
            }}>등록 사진 제거</button>
          )}
          <p className="muted small" role="status">{message || '사진과 대사는 이 기기에만 저장됩니다. 같은 화면을 쓰는 단계에는 함께 표시됩니다.'}</p>
        </div>
      )}
    </figure>
  );
}
