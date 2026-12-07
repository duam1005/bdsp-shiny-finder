import { useMemo, useState } from 'react';
import { tsvOf, useStore } from '../../state/store';
import { useNav } from '../../state/nav';
import { STARTERS, getStarter } from '../../core/species';
import { NATURES_KO, generateStatic8 } from '../../core/static8';
import { Xorshift } from '../../core/xorshift';
import { calibrateFromResult } from '../../core/starterTimeline';
import { exportLog } from '../../lib/exportLog';
import { genderKo, shinyMark } from '../TargetPanel';
import { ActionBox, Fold, NextButton } from '../ui';

const WINDOW = 300;
type YN = '' | 'y' | 'n' | '?';

export function ResultGuide() {
  const { session } = useStore();
  const last = session.outcomes[session.outcomes.length - 1];
  return (
    <ActionBox
      tone={last ? 'ok' : 'progress'}
      doNow={[{ text: '받은 포켓몬의 정보 화면을 열고, 아래 질문에 차례대로 답하세요.' }]}
      dont={[
        { text: '성격을 짐작으로 입력하지 마세요. 게임 화면에서 확인하세요.' },
        { text: '후보가 없을 때 보정을 적용하지 마세요.' },
      ]}
      success={[
        { text: '결과 입력 완료', done: !!last },
        { text: 'JSON 기록 내보내기', done: !!last?.exported },
      ]}
    />
  );
}

export function ResultStep() {
  const { session, settings, setSettings, setSession, log } = useStore();
  const { go } = useNav();
  const adv = settings.mode === 'advanced';
  const { seed, target } = session;
  const [species, setSpecies] = useState(settings.starterId);
  const [shiny, setShiny] = useState<YN>('');
  const [nature, setNature] = useState<number | ''>('');
  const [gender, setGender] = useState<'' | '0' | '1'>('');
  const [exported, setExported] = useState(false);
  const [pick, setPick] = useState<number | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const t = getStarter(species);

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

  const chosen = candidates.find((c) => c.advances === pick) ?? candidates[0] ?? null;
  const answered = shiny !== '' && nature !== '';
  const hit = chosen && chosen.offset === 0;

  const record = (applied: boolean) => {
    const offset = chosen ? chosen.offset : null;
    setSession({
      outcomes: [...session.outcomes, { time: Date.now(), target: target?.advances ?? null, starterId: species, shiny: shiny === '' || shiny === '?' ? null : shiny === 'y', nature: nature === '' ? null : nature, offset, exported }],
    });
    log('result', `결과: ${t.nameKo} ${shiny === 'y' ? '이로치' : shiny === 'n' ? '일반' : '이로치 모름'} ${nature !== '' ? NATURES_KO[nature] : ''} 오차 ${offset ?? '없음'}${applied ? ' (보정 적용)' : ''}`);
  };

  const apply = () => {
    if (!target || !chosen) return;
    const c = calibrateFromResult(settings.timeline, target.advances, chosen.advances);
    setSettings({ timeline: c.suggested });
    setSession({ calibrations: [...session.calibrations, { time: Date.now(), target: target.advances, hit: chosen.advances, offset: c.offset }] });
    log('calibration', `지연 보정: 목표 ${target.advances}, 실제 ${chosen.advances}, 오차 ${c.offset > 0 ? '+' : ''}${c.offset}`, c);
    record(true);
    setSaved(`2차 지연값을 ${settings.timeline.advanceDelay2} → ${c.suggested.advanceDelay2}로 바꿨습니다. 다음 시도부터 반영됩니다.`);
  };

  const skip = () => {
    record(false);
    setSaved('결과만 기록했습니다 (보정 안 함).');
  };

  const nextAttempt = () => {
    setSession({ seed: null, anchor: null, target: null, plan: null });
    go('eye');
  };

  const q = (n: number, title: string, children: React.ReactNode, done: boolean) => (
    <div className={`qcard ${done ? 'done' : ''}`}>
      <div className="qtitle"><span className="num">{done ? '✓' : n}</span> {title}</div>
      {children}
    </div>
  );
  const yn = (v: YN, set: (v: YN) => void, opts: [YN, string][]) => (
    <div className="seg">
      {opts.map(([k, label]) => <button key={k} className={v === k ? 'on' : ''} onClick={() => set(k)}>{label}</button>)}
    </div>
  );

  return (
    <section>
      {!target && <div className="alert warn"><b>⚠️ 목표 정보가 없습니다</b><span>3단계에서 계산한 목표가 있어야 오차를 계산할 수 있습니다. 결과 기록만 남길 수 있습니다.</span></div>}
      {q(1, '어떤 포켓몬이 나왔나요?', (
        <div className="seg">
          {STARTERS.map((s) => <button key={s.id} className={species === s.id ? 'on' : ''} onClick={() => setSpecies(s.id)}>{s.nameKo}</button>)}
        </div>
      ), true)}
      {q(2, '이로치였나요?', (
        <>
          {yn(shiny, setShiny, [['y', '✨ 예'], ['n', '아니요'], ['?', '모르겠어요']])}
          <p className="muted small">이로치는 몸 색이 평소와 다르고, 등장할 때 반짝이는 효과가 나옵니다.</p>
        </>
      ), shiny !== '')}
      {q(3, '성격은 무엇인가요?', (
        <>
          <select value={nature} onChange={(e) => setNature(e.target.value === '' ? '' : Number(e.target.value))} aria-label="성격">
            <option value="">성격 선택</option>
            {NATURES_KO.map((n, i) => <option key={i} value={i}>{n}</option>)}
          </select>
          <label className="field">
            성별 (알면 — 후보를 더 좁혀 줍니다)
            <select value={gender} onChange={(e) => setGender(e.target.value as '' | '0' | '1')}>
              <option value="">모름</option><option value="0">♂ 수컷</option><option value="1">♀ 암컷</option>
            </select>
          </label>
          <p className="muted small">포켓몬 정보 화면에서 확인할 수 있습니다.</p>
        </>
      ), nature !== '')}

      {answered && target && (
        <div className={`card verdict ${hit ? 'ok-card' : chosen ? 'warn-card' : 'bad-card'}`}>
          {hit ? (
            <>
              <h3>🎉 목표를 정확히 맞췄습니다!</h3>
              <p>보정할 필요가 없습니다. 이 결과를 기록해 주세요 — 실제 스위치 검증에 큰 도움이 됩니다.</p>
            </>
          ) : chosen ? (
            <>
              <h3>목표보다 난수 {Math.abs(chosen.offset)}개만큼 {chosen.offset > 0 ? "늦게" : "일찍"} 결정되었습니다</h3>
              <p className="big-advice">
                {chosen.offset > 0
                  ? '👉 다음 시도에서는 타이밍을 조금 앞당겨야 합니다.'
                  : '👉 다음 시도에서는 타이밍을 조금 늦춰야 합니다.'}
              </p>
              <p>직접 일찍/늦게 누를 필요는 없습니다. 아래 <b>보정 적용</b>을 누르면 앱이 알림 시각을 그만큼 {chosen.offset > 0 ? '앞당깁니다' : '늦춥니다'}.</p>
              <p className="muted small">
                보정은 같은 방향으로 비슷하게 어긋날 때 효과가 있습니다. 한 번만 크게 빗나갔다면 버튼을 누른 타이밍 실수일 수 있으니, 먼저 그대로 한 번 더 해 보세요.
              </p>
              {candidates.length > 1 && (
                <Fold title={`다른 후보 ${candidates.length - 1}개 보기 (성별을 입력하면 줄어듭니다)`} open={adv}>
                  <table>
                    <thead><tr><th>난수</th><th>어긋남</th><th>이로치</th><th>성별</th><th>개체값</th><th /></tr></thead>
                    <tbody>
                      {candidates.slice(0, 20).map((c) => (
                        <tr key={c.advances} className={chosen.advances === c.advances ? 'sel' : ''}>
                          <td className="mono">{c.advances}</td>
                          <td className="mono">{c.offset > 0 ? '+' : ''}{c.offset}</td>
                          <td>{shinyMark(c.shiny) || '-'}</td>
                          <td>{genderKo(c.gender)}</td>
                          <td className="mono">{c.ivs.join('/')}</td>
                          <td><button className="mini" onClick={() => setPick(c.advances)}>이것</button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </Fold>
              )}
            </>
          ) : (
            <>
              <h3>목표 근처(±{WINDOW})에서 같은 결과를 찾지 못했습니다</h3>
              <p>시드나 다시 찾기가 틀렸거나, 다른 장면에서 버튼을 눌렀을 가능성이 큽니다. <b>보정하지 말고</b> 2단계부터 다시 하세요.</p>
              <p className="muted small">성격을 잘못 입력하지 않았는지도 확인하세요.</p>
            </>
          )}
        </div>
      )}

      {answered && q(4, 'JSON 기록을 내보냈나요?', (
        <>
          <button className={`big ${exported ? '' : 'primary'}`} onClick={() => void exportLog(settings, session).then(() => setExported(true))}>
            {exported ? '내보냈어요 ✓ (다시 내보내기)' : '📤 JSON 기록 내보내기'}
          </button>
          <p className="muted small">실패 원인을 분석하고 지연값을 검증하는 데 쓰입니다. 공유 화면에서 ‘파일에 저장’이나 메신저를 고르세요.</p>
        </>
      ), exported)}

      {answered && !saved && q(5, chosen && !hit ? '결과를 반영해 다음 시도용 보정값을 적용할까요?' : '결과를 기록할까요?', (
        <div className="row">
          {chosen && !hit && target && (
            <button className="big primary" onClick={apply}>보정 적용 (2차 지연 {settings.timeline.advanceDelay2} → {settings.timeline.advanceDelay2 + chosen.offset})</button>
          )}
          <button className="big" onClick={skip}>{chosen && !hit ? '보정 없이 기록만' : '기록하기'}</button>
        </div>
      ), !!saved)}

      {saved && (
        <div className="card ok-card">
          <p>✅ {saved}</p>
          <p>다음 시도: 게임을 다시 켜고(저장한 곳 = 주인공 방에서 시작) 2단계부터 다시 하세요.</p>
          <NextButton onClick={nextAttempt}>다음 시도 시작 (2단계로) →</NextButton>
        </div>
      )}

      {session.outcomes.length > 0 && (
        <Fold title={`지금까지 결과 ${session.outcomes.length}번`} open={adv}>
          <ul className="small">
            {session.outcomes.map((o, i) => (
              <li key={i}>
                {new Date(o.time).toLocaleString('ko-KR')} · {getStarter(o.starterId).nameKo} · {o.shiny === null ? '이로치 모름' : o.shiny ? '이로치' : '일반'}
                {o.nature !== null && <> · {NATURES_KO[o.nature]}</>} · {o.offset === null ? '후보 없음' : o.offset === 0 ? '정확히 맞춤' : `어긋남 ${o.offset > 0 ? '+' : ''}${o.offset}`}
              </li>
            ))}
          </ul>
        </Fold>
      )}
    </section>
  );
}
