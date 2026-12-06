import { useMemo, useState } from 'react';
import { tsvOf, useStore } from '../state/store';
import { getStarter } from '../core/species';
import { NATURES_KO, generateStatic8 } from '../core/static8';
import { Xorshift } from '../core/xorshift';
import { calibrateFromResult } from '../core/starterTimeline';
import { genderKo, shinyMark } from './TargetPanel';

const WINDOW = 300;

export function ResultPanel() {
  const { session, settings, setSettings, setSession, log } = useStore();
  const [nature, setNature] = useState<number | ''>('');
  const [gender, setGender] = useState<'' | '0' | '1'>('');
  const [shiny, setShiny] = useState<'' | 'y' | 'n'>('');
  const [applied, setApplied] = useState<string | null>(null);
  const { seed, target } = session;
  const t = getStarter(settings.starterId);

  const candidates = useMemo(() => {
    if (!seed || !target || nature === '') return [];
    const from = Math.max(0, target.advances - WINDOW);
    const x = Xorshift.fromState(seed.state).advance(from);
    const out = [];
    for (let a = from; a <= target.advances + WINDOW; a++) {
      const r = generateStatic8(x.clone(), t, tsvOf(settings) ?? 0, a);
      x.next();
      if (r.nature !== nature) continue;
      if (gender !== '' && r.gender !== Number(gender)) continue;
      if (shiny === 'y' && !r.shiny) continue;
      if (shiny === 'n' && r.shiny) continue;
      out.push({ ...r, offset: a - target.advances });
    }
    return out.sort((p, q) => Math.abs(p.offset) - Math.abs(q.offset));
  }, [seed, target, nature, gender, shiny, t, settings]);

  const apply = (hit: number) => {
    if (!target) return;
    const c = calibrateFromResult(settings.timeline, target.advances, hit);
    setSettings({ timeline: c.suggested });
    setSession({ calibrations: [...session.calibrations, { time: Date.now(), target: target.advances, hit, offset: c.offset }] });
    log('calibration', `결과 보정: 목표 ${target.advances}, 실제 ${hit}, 오차 ${c.offset > 0 ? '+' : ''}${c.offset}`, c);
    setApplied(`advance_delay_2를 ${settings.timeline.advanceDelay2} → ${c.suggested.advanceDelay2}로 바꿨습니다. 같은 시드로 다시 재식별 후 재시도하세요.`);
  };

  return (
    <section>
      <h2>4단계 · 결과 입력과 오차 보정</h2>
      <p>
        받은 {t.nameKo}의 성격·성별(·이로치 여부)을 입력하면, 목표 주변 ±{WINDOW} 난수에서 같은 포켓몬이 나오는 위치를 찾아 실제로 맞춘 난수와 오차를 계산합니다.
      </p>
      {!target && <p className="warn-text">목표가 선택되어 있어야 합니다.</p>}
      <div className="field">
        성격
        <select value={nature} onChange={(e) => setNature(e.target.value === '' ? '' : Number(e.target.value))}>
          <option value="">선택</option>
          {NATURES_KO.map((n, i) => <option key={i} value={i}>{n}</option>)}
        </select>
      </div>
      <div className="field">
        성별
        <select value={gender} onChange={(e) => setGender(e.target.value as '' | '0' | '1')}>
          <option value="">모름</option><option value="0">♂</option><option value="1">♀</option>
        </select>
      </div>
      <div className="field">
        이로치
        <select value={shiny} onChange={(e) => setShiny(e.target.value as '' | 'y' | 'n')}>
          <option value="">모름</option><option value="y">예</option><option value="n">아니오</option>
        </select>
      </div>
      {nature !== '' && target && (
        <div className="results">
          <p>후보 {candidates.length}개 (오차가 작은 순). 후보가 여러 개면 성별·개체값 판정으로 좁히세요.</p>
          <table>
            <thead><tr><th>난수</th><th>오차</th><th>이로치</th><th>성별</th><th>개체값</th><th /></tr></thead>
            <tbody>
              {candidates.slice(0, 30).map((c) => (
                <tr key={c.advances}>
                  <td className="mono">{c.advances}</td>
                  <td className="mono">{c.offset > 0 ? '+' : ''}{c.offset}</td>
                  <td>{shinyMark(c.shiny) || '-'}</td>
                  <td>{genderKo(c.gender)}</td>
                  <td className="mono">{c.ivs.join('/')}</td>
                  <td><button className="mini" onClick={() => apply(c.advances)}>이 위치로 보정</button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {applied && <p className="ok-text">{applied}</p>}
      {session.calibrations.length > 0 && (
        <div className="card">
          <h3>보정 기록</h3>
          <ul className="mono small">
            {session.calibrations.map((c, i) => (
              <li key={i}>{new Date(c.time).toLocaleString('ko-KR')} 목표 {c.target} 실제 {c.hit} 오차 {c.offset > 0 ? '+' : ''}{c.offset}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
