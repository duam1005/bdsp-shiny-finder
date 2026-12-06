import { useState } from 'react';
import { useCapture } from '../state/capture';
import { useStore } from '../state/store';
import { CaptureControls } from './CaptureControls';
import { callWorker } from '../lib/rpc';
import type { RobustResult } from '../core/robust';
import { parseState, stateToHex, stateToSeed64 } from '../core/xorshift';

const FAILURE_KO: Record<string, string> = {
  'too-few-blinks': '깜빡임이 부족합니다 (최소 33회, 권장 40회).',
  'rank-deficient': '관측값으로 시드를 하나로 정할 수 없습니다. 더 측정하세요.',
  inconsistent: '관측값끼리 모순됩니다 — 깜빡임 오검출/누락 또는 간격 반올림 오류가 있습니다.',
  'validation-failed': '계산된 시드가 관측한 깜빡임을 재현하지 못했습니다 — 오검출이 있습니다.',
};

export function SeedPanel() {
  const { session, setSession, log } = useStore();
  const cap = useCapture();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const blinks = cap.capture.purpose === 'seed' ? cap.capture.blinks : [];

  const analyze = async () => {
    setBusy(true);
    setMsg(null);
    try {
      const obs = blinks.map((b) => ({ type: b.type, interval: b.interval, rawInterval: b.rawInterval, intervalUncertain: b.intervalUncertain, typeUncertain: b.typeUncertain }));
      const r = await callWorker<RobustResult>({ op: 'recov', blinks: obs, npc: 0 });
      log('seed', r.ok ? '시드 복원 성공' : `시드 복원 실패: ${r.failure}`, { result: r, blinks: obs });
      if (!r.ok || !r.state) {
        setMsg(FAILURE_KO[r.failure ?? ''] ?? '시드 복원 실패');
        return;
      }
      const last = blinks[blinks.length - 1];
      setSession({
        seed: { state: r.state, source: cap.capture.mode === 'manual' ? 'manual-tap' : 'camera', time: Date.now(), validatedBlinks: r.validatedBlinks ?? 0, correction: r.correction, blinks: obs },
        anchor: { anchor: { state: r.state, counter: 0, tickTime0: last.time }, npc: 0, source: 'home', time: Date.now() },
        plan: null,
      });
      setMsg(r.correction ? `성공 (자동 보정 적용: ${r.correction})` : '성공');
    } catch (e) {
      setMsg(String(e));
    } finally {
      setBusy(false);
    }
  };

  const useTyped = () => {
    const s = parseState(typed);
    if (!s) {
      setMsg('형식 오류: 32비트 16진수 4개(S0 S1 S2 S3) 또는 64비트 2개를 입력하세요.');
      return;
    }
    setSession({ seed: { state: s, source: 'typed', time: Date.now(), validatedBlinks: 0, correction: null }, anchor: null, plan: null });
    log('seed', '시드 직접 입력', { state: s });
    setMsg('입력한 시드를 저장했습니다. 현재 위치는 모르므로 마음호수에서 재식별이 필요합니다.');
  };

  const seed = session.seed;
  return (
    <section>
      <h2>1단계 · 초기 시드 찾기 (주인공 방)</h2>
      <p>
        게임을 켜고 <b>주인공 집 2층 방</b>에서 메뉴를 닫고 가만히 서 있으세요. 주인공의 눈 깜빡임을 40회 관측하면
        Xorshift128 내부 상태(시드)를 GF(2) 선형대수로 복원합니다. 약 5~7분 걸립니다.
      </p>
      <CaptureControls purpose="seed" goal={40} label="깜빡임 측정" />
      <div className="row">
        <button className="big primary" disabled={busy || blinks.length < 33 || cap.capture.running} onClick={() => void analyze()}>
          {busy ? '계산 중…' : '시드 계산'}
        </button>
      </div>
      {msg && <p className={msg.startsWith('성공') ? 'ok-text' : 'error'}>{msg}</p>}
      {seed && (
        <div className="card">
          <h3>현재 시드</h3>
          <p className="mono big-mono">{stateToHex(seed.state).join(' ')}</p>
          <p className="mono">PokeFinder: {stateToSeed64(seed.state).join(' ')}</p>
          <p className="muted">
            출처: {seed.source === 'camera' ? '카메라 관측' : seed.source === 'manual-tap' ? '수동 탭 관측' : '직접 입력(검증 안 됨)'}
            {seed.validatedBlinks > 0 && <> · 깜빡임 {seed.validatedBlinks}회 전부 재현 검증 통과</>}
            {seed.correction && <> · 보정: {seed.correction}</>}
          </p>
          <p className="muted">이 시드는 ‘난수 0’ 기준입니다. 이후 표시되는 모든 난수 번호(PokeFinder 소비 수)는 이 시드부터 셉니다.</p>
        </div>
      )}
      <details>
        <summary>시드 직접 입력 (Project_Xs 등에서 얻은 값)</summary>
        <input className="mono wide" placeholder="S0 S1 S2 S3 (16진수)" value={typed} onChange={(e) => setTyped(e.target.value)} />
        <button onClick={useTyped}>입력한 시드 사용</button>
      </details>
    </section>
  );
}
