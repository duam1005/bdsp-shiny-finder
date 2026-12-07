import { useState } from 'react';
import { tsvOf, useStore } from '../state/store';
import { DISABLED_TARGETS, STARTERS, getStarter } from '../core/species';
import { NATURES_KO, type Static8Filter, type Static8Result } from '../core/static8';
import { callWorker } from '../lib/rpc';
import { counterAt, pressToGeneration } from '../core/starterTimeline';
import { fmtDuration, nowMs } from '../lib/time';

const STATS = ['H', 'A', 'B', 'C', 'D', 'S'];

export function shinyMark(s: number) {
  return s === 2 ? '◆ 이로치(마름모)' : s === 1 ? '★ 이로치(별)' : '';
}
export const genderKo = (g: number) => (g === 0 ? '♂' : g === 1 ? '♀' : '-');

export function TargetPanel({ embedded = false }: { embedded?: boolean }) {
  const { session, settings, setSettings, setSession, log } = useStore();
  const [shinyOnly, setShinyOnly] = useState(true);
  const [natures, setNatures] = useState<number[]>([]);
  const [gender, setGender] = useState<'' | '0' | '1'>('');
  const [ivMin, setIvMin] = useState([0, 0, 0, 0, 0, 0]);
  const [range, setRange] = useState(200000);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Static8Result[] | null>(null);
  const [searchedFrom, setSearchedFrom] = useState(0);
  const seed = session.seed;
  const tsv = tsvOf(settings);
  const t = getStarter(settings.starterId);
  // ETA estimate uses the lake rate (player + rival roll every tick)
  const rate = (settings.timeline.npc + 1) / settings.timeline.tickPeriod;

  const search = async () => {
    if (!seed) return;
    setBusy(true);
    const anchor = session.anchor;
    const cur = anchor ? counterAt(anchor.anchor, { ...settings.timeline, npc: anchor.npc }, nowMs()) : 0;
    const initial = cur + pressToGeneration(settings.timeline) + 2 * 60; // ≥ 1 minute of lead
    const filter: Static8Filter = {
      shinyOnly,
      natures,
      gender: gender === '' ? null : (Number(gender) as 0 | 1),
      ivMin,
    };
    try {
      const r = await callWorker<Static8Result[]>({
        op: 'search', state: seed.state, starterId: t.id, tsv: tsv ?? 0, initial, max: range, filter, limit: 300,
      });
      setSearchedFrom(cur);
      setResults(r);
      log('search', `${t.nameKo} 검색 ${initial}~${initial + range}: ${r.length}건`, { filter });
    } finally {
      setBusy(false);
    }
  };

  const pick = (r: Static8Result) => {
    setSession({ target: r, plan: null });
    log('target', `목표 선택: ${t.nameKo} 난수 ${r.advances}`, r);
  };

  return (
    <section>
      {!embedded && <h2>목표 검색</h2>}
      {!seed && <p className="warn-text">먼저 2단계에서 시드를 찾으세요.</p>}
      <div className="seg" role="radiogroup" aria-label="스타팅 포켓몬">
        {STARTERS.map((s) => (
          <button key={s.id} className={settings.starterId === s.id ? 'on' : ''} onClick={() => setSettings({ starterId: s.id })}>
            {s.nameKo}
          </button>
        ))}
      </div>
      <p className="muted">
        스타팅 포켓몬: Lv.5, 고정 개체값 0개, 특성 {t.abilitiesKo[0]}(숨겨진 특성 없음), 성비 ♂87.5%.
        이로치 판정은 게임 내부 가짜 ID(난수)로 정해지므로 <b>내 TID/SID와 무관</b>합니다 (PokeFinder StaticGenerator8 기준).
        스타팅은 특성이 하나뿐이라 특성 조건은 의미가 없어 넣지 않았습니다.
      </p>
      <label className="check">
        <input type="checkbox" checked={shinyOnly} onChange={(e) => setShinyOnly(e.target.checked)} /> 이로치만
      </label>
      <div className="field">
        성별
        <select value={gender} onChange={(e) => setGender(e.target.value as '' | '0' | '1')}>
          <option value="">상관없음</option>
          <option value="0">♂</option>
          <option value="1">♀</option>
        </select>
      </div>
      <details>
        <summary>성격 선택 ({natures.length ? natures.map((n) => NATURES_KO[n]).join(', ') : '전체'})</summary>
        <div className="chips">
          {NATURES_KO.map((n, i) => (
            <button key={i} className={`chip ${natures.includes(i) ? 'on' : ''}`}
              onClick={() => setNatures(natures.includes(i) ? natures.filter((x) => x !== i) : [...natures, i])}>
              {n}
            </button>
          ))}
        </div>
      </details>
      <details>
        <summary>개체값 최소값</summary>
        <div className="ivgrid">
          {STATS.map((s, i) => (
            <label key={s}>
              {s}
              <input type="number" inputMode="numeric" min={0} max={31} value={ivMin[i]}
                onChange={(e) => setIvMin(ivMin.map((v, j) => (j === i ? Math.max(0, Math.min(31, Number(e.target.value) || 0)) : v)))} />
            </label>
          ))}
        </div>
      </details>
      <details>
        <summary>TID / SID (선택 — PID 표시용, 이로치 판정과 무관)</summary>
        <div className="row">
          <input inputMode="numeric" placeholder="TID" value={settings.tid} onChange={(e) => setSettings({ tid: e.target.value })} />
          <input inputMode="numeric" placeholder="SID" value={settings.sid} onChange={(e) => setSettings({ sid: e.target.value })} />
        </div>
      </details>
      <label className="field">
        검색 범위 (지금 위치부터 난수 개수)
        <input type="number" inputMode="numeric" value={range} onChange={(e) => setRange(Math.max(1000, Math.min(5_000_000, Number(e.target.value) || 0)))} />
      </label>
      <button className="big primary" disabled={!seed || busy} onClick={() => void search()}>
        {busy ? '검색 중…' : '검색'}
      </button>
      {results && (
        <div className="results">
          <p>{results.length}건{results.length >= 300 ? ' (최대 300건 표시)' : ''} · 예상 대기시간은 마음호수 기준 ({rate.toFixed(2)} 난수/초)</p>
          <table>
            <thead>
              <tr><th>난수</th><th>이로치</th><th>성격</th><th>성별</th><th>개체값</th><th>대기</th><th /></tr>
            </thead>
            <tbody>
              {results.map((r) => (
                <tr key={r.advances} className={session.target?.advances === r.advances ? 'sel' : ''}>
                  <td className="mono">{r.advances}</td>
                  <td>{shinyMark(r.shiny) || '-'}</td>
                  <td>{NATURES_KO[r.nature]}</td>
                  <td>{genderKo(r.gender)}</td>
                  <td className="mono">{r.ivs.join('/')}</td>
                  <td>{fmtDuration((r.advances - searchedFrom) / rate)}</td>
                  <td><button className="mini" onClick={() => pick(r)}>선택</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {session.target && (
        <div className="card">
          <h3>선택한 목표</h3>
          <p>
            난수 <b className="mono">{session.target.advances}</b> · {shinyMark(session.target.shiny) || '이로치 아님'} ·{' '}
            {NATURES_KO[session.target.nature]} · {genderKo(session.target.gender)} · 개체값 {session.target.ivs.join('/')}
            {tsv !== null && <> · PID {session.target.pid.toString(16).toUpperCase()}</>}
          </p>
        </div>
      )}
      <details>
        <summary>지원 예정 (현재 비활성화)</summary>
        <ul>
          {DISABLED_TARGETS.map((d) => (
            <li key={d.nameKo}>
              <b>{d.nameKo}</b> — {d.reason}
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
