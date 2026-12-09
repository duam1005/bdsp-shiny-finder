import { useEffect, useRef, useState } from 'react';
import { useCapture } from '../../state/capture';
import { useStore } from '../../state/store';
import { useNav } from '../../state/nav';
import { CaptureControls } from '../CaptureControls';
import { EyeSetup } from '../EyeSetup';
import { callWorker } from '../../lib/rpc';
import type { RobustResult } from '../../core/robust';
import { parseState, stateToHex, stateToSeed64 } from '../../core/xorshift';
import { cleanSegmentStart, type BlinkEvent } from '../../vision/blinkDetector';
import { ActionBox, Fold, NextButton } from '../ui';

const GOAL = 40;
const MIN = 33;

const FAILURE_KO: Record<string, { title: string; what: string }> = {
  'too-few-blinks': { title: '깜빡임 기록이 부족합니다', what: `최소 ${MIN}번, 권장 ${GOAL}번이 필요합니다. 측정을 다시 시작하세요.` },
  'rank-deficient': { title: '이 기록만으로는 시드를 하나로 정할 수 없습니다', what: '드문 경우입니다. 처음부터 다시 측정하세요.' },
  inconsistent: {
    title: '기록끼리 맞지 않습니다',
    what: '깜빡임 하나가 잘못 잡혔거나(대기 모션·흔들림) 놓쳤습니다. 앱이 자동 보정을 시도했지만 실패했습니다. 카메라 위치와 눈 네모를 확인하고 처음부터 다시 측정하세요.',
  },
  'validation-failed': {
    title: '계산한 시드가 기록을 재현하지 못했습니다',
    what: '잘못 잡힌 깜빡임이 있습니다. 틀린 시드를 쓰지 않도록 결과를 버렸습니다. 처음부터 다시 측정하세요.',
  },
};

export function EyeGuide() {
  const cap = useCapture();
  const { session } = useStore();
  const c = cap.capture;
  const mine = c.purpose === 'seed';
  const n = mine ? c.blinks.length : 0;
  const eye = cap.eye;
  let now: string;
  if (session.seed) now = '시드를 찾았습니다. 아래 ‘다음’을 눌러 3단계로 가세요.';
  else if (!cap.cameraOn) now = '게임에서 주인공 방에 가만히 선 다음, ‘카메라 켜기’를 누르세요.';
  else if (!eye.roi) now = '카메라 화면에서 주인공의 눈을 손가락으로 드래그해 네모로 감싸세요.';
  else if (!eye.template) now = '주인공이 눈을 뜨고 있을 때 ‘눈 기준 이미지 저장’을 누르세요.';
  else if (mine && c.running) now = '아이폰과 게임을 건드리지 말고 기다리세요 (3~6분).';
  else if (n >= MIN) now = '시드를 계산하는 중이거나, ‘시드 계산’을 누르세요.';
  else now = '‘깜빡임 측정 시작’을 누르고 그대로 기다리세요.';
  const bad = cap.quality?.issues.some((i) => i === 'motion' || i === 'lost' || i === 'shake');
  return (
    <>
    <ActionBox
      tone={session.seed ? 'ok' : bad ? 'bad' : 'progress'}
      doNow={[{ text: now }, { text: '캐릭터가 눈만 깜빡이는지 확인하세요.' }]}
      dont={[
        { text: '기지개 등 대기 모션 중에 측정을 시작하지 마세요.' },
        { text: '측정 중 캐릭터를 움직이거나 메뉴를 열지 마세요.' },
        { text: '아이폰이 흔들리면 안 됩니다.' },
      ]}
      success={[
        { text: `깜빡임 ${Math.min(n, GOAL)} / ${GOAL}번 기록`, done: !!session.seed || n >= GOAL },
        { text: '시드 계산 성공 (기록한 깜빡임을 전부 재현하는지 검증 통과)', done: !!session.seed },
      ]}
    />
    <div className="card scene-card">
        <b>📍 장면: 주인공 집 2층 방</b>
        <p>저장한 곳에서 게임을 시작해 방 안에 <b>가만히 서 있으세요</b>. 메뉴와 대사 창은 닫아 두세요.</p>
      </div>
    </>
  );
}

export function EyeStep() {
  const { session, settings, setSession, setSettings, log } = useStore();
  const cap = useCapture();
  const { go } = useNav();
  const adv = settings.mode === 'advanced';
  const [busy, setBusy] = useState(false);
  const [fail, setFail] = useState<{ title: string; what: string } | null>(null);
  const [okMsg, setOkMsg] = useState<string | null>(null);
  const [typed, setTyped] = useState('');
  const c = cap.capture;
  const blinks = c.purpose === 'seed' ? c.blinks : [];
  const autoDone = useRef<number | null>(null);

  useEffect(() => cap.setScene('room'), [cap.setScene]);

  const toObs = (list: BlinkEvent[]) =>
    list.map((b) => ({ type: b.type, interval: b.interval, rawInterval: b.rawInterval, intervalUncertain: b.intervalUncertain, typeUncertain: b.typeUncertain }));

  /** Full record first; after an idle motion also the clean part after the last motion. */
  const recover = async (list: BlinkEvent[]) => {
    let r = await callWorker<RobustResult>({ op: 'recov', blinks: toObs(list), npc: 0 });
    let used = list;
    const segStart = cleanSegmentStart(list);
    if (!r.ok && segStart > 0 && list.length - segStart >= MIN) {
      used = list.slice(segStart);
      const r2 = await callWorker<RobustResult>({ op: 'recov', blinks: toObs(used), npc: 0 });
      if (r2.ok) r = { ...r2, correction: [`대기 모션 뒤 기록 ${used.length}개만 사용`, r2.correction].filter(Boolean).join(', ') };
    }
    return { r, used };
  };

  const accept = (r: RobustResult, used: BlinkEvent[]) => {
    const last = used[used.length - 1];
    setSession({
      seed: { state: r.state!, source: c.mode === 'manual' ? 'manual-tap' : 'camera', time: Date.now(), validatedBlinks: r.validatedBlinks ?? 0, correction: r.correction, blinks: toObs(used) },
      anchor: { anchor: { state: r.state!, counter: 0, tickTime0: last.time }, npc: 0, source: 'home', time: Date.now() },
      target: null,
      plan: null,
    });
    setOkMsg(r.correction ? `자동 보정 후 성공 (${r.correction})` : null);
  };

  const analyze = async () => {
    if (c.interrupted) {
      setFail({ title: '측정이 중간에 끊겼습니다', what: '카메라가 끊긴 동안의 깜빡임을 알 수 없어 이 기록으로는 계산하지 않습니다. ‘처음부터 다시 측정’을 누르세요.' });
      return;
    }
    setBusy(true);
    setFail(null);
    setOkMsg(null);
    try {
      const list = blinks.slice();
      const { r, used } = await recover(list);
      log('seed', r.ok ? '시드 복원 성공' : `시드 복원 실패: ${r.failure}`, { result: r, blinks: toObs(list), usedFrom: list.length - used.length, motions: c.motions });
      if (!r.ok || !r.state) {
        const f = FAILURE_KO[r.failure ?? ''] ?? { title: '시드를 찾지 못했습니다', what: '처음부터 다시 측정하세요.' };
        setFail(c.motions > 0 && r.failure !== 'too-few-blinks'
          ? { title: f.title, what: `측정 중 대기 모션이 ${c.motions}번 있었습니다. 대기 모션이 진짜 깜빡임을 가렸을 수 있습니다. 캐릭터를 잠깐 움직였다가 다시 가만히 세운 뒤 처음부터 측정하세요.` }
          : f);
        return;
      }
      accept(r, used);
    } catch (e) {
      setFail({ title: '계산 중 오류', what: String(e) });
    } finally {
      setBusy(false);
    }
  };

  // After an idle motion the measurement keeps going; as soon as the record already validates,
  // finish early instead of waiting for the extended goal.
  const liveTry = useRef(0);
  useEffect(() => {
    if (c.purpose !== 'seed' || !c.running || c.motions === 0 || blinks.length < GOAL) return;
    if (session.seed && session.seed.time >= c.startedAt) return;
    if (liveTry.current === blinks.length) return;
    liveTry.current = blinks.length;
    const snapshot = blinks.slice();
    void recover(snapshot).then(({ r, used }) => {
      if (!r.ok || !r.state || !capRef.current.running) return;
      cap.stopCapture();
      autoDone.current = c.startedAt;
      log('seed', '시드 복원 성공 (대기 모션 뒤 연장 측정 중)', { result: r, usedFrom: snapshot.length - used.length });
      accept(r, used);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blinks.length, c.running, c.motions]);
  const capRef = useRef(c);
  capRef.current = c;

  // compute automatically as soon as a measurement finishes with enough blinks; skip when the
  // current seed already came from this measurement (e.g. after returning to this screen)
  useEffect(() => {
    const fromThis = !!session.seed && session.seed.time >= c.startedAt;
    if (c.purpose === 'seed' && !c.running && !c.interrupted && blinks.length >= GOAL && autoDone.current !== c.startedAt && !busy && !fromThis) {
      autoDone.current = c.startedAt;
      void analyze();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.running, c.purpose, blinks.length, c.startedAt]);

  const useTyped = () => {
    const s = parseState(typed);
    if (!s) {
      setFail({ title: '입력 형식 오류', what: '32비트 16진수 4개(S0 S1 S2 S3) 또는 64비트 2개를 입력하세요.' });
      return;
    }
    setSession({ seed: { state: s, source: 'typed', time: Date.now(), validatedBlinks: 0, correction: null }, anchor: null, target: null, plan: null });
    log('seed', '시드 직접 입력', { state: s });
    setOkMsg('입력한 시드를 저장했습니다. 지금 위치는 모르므로 3단계에서 다시 찾기가 꼭 필요합니다.');
  };

  const seed = session.seed;
  return (
    <section>
      <EyeSetup who="주인공" />
      <CaptureControls purpose="seed" goal={GOAL} label="깜빡임 측정" minimum={MIN} />
      {busy && <p className="info-box">시드를 계산하는 중… (몇 초 걸립니다)</p>}
      {!seed && !busy && blinks.length >= MIN && !c.running && (
        <button className="big primary wide-btn" onClick={() => void analyze()}>시드 계산</button>
      )}
      {fail && (
        <div className="alert bad">
          <b>⛔ {fail.title}</b>
          <span>{fail.what}</span>
        </div>
      )}
      {seed && (
        <div className="card ok-card">
          <h3>✅ 시드를 찾았습니다</h3>
          <p>
            {seed.source === 'typed' ? '직접 입력한 시드입니다 (검증 안 됨).' : `기록한 깜빡임 ${seed.validatedBlinks}번을 이 시드가 전부 똑같이 재현하는 것을 확인했습니다.`}
            {okMsg && <> {okMsg}</>}
          </p>
          <p>이제 게임을 진행해 마음호수로 가세요. 다음 단계에서 위치를 다시 찾습니다.</p>
          <Fold title="시드 값 보기" open={adv}>
            <p className="mono big-mono">{stateToHex(seed.state).join(' ')}</p>
            <p className="mono small">PokeFinder 형식: {stateToSeed64(seed.state).join(' ')}</p>
          </Fold>
          <NextButton onClick={() => go('lake')}>다음: 3단계 장면 이동 / 다시 찾기 →</NextButton>
          <button className="link" onClick={() => setSession({ seed: null, anchor: null, target: null, plan: null })}>이 시드 버리고 다시 측정</button>
        </div>
      )}
      {adv && (
        <>
          <Fold title="고급: 시드 직접 입력 (Project_Xs 등에서 얻은 값)">
            <input className="mono wide" placeholder="S0 S1 S2 S3 (16진수)" value={typed} onChange={(e) => setTyped(e.target.value)} />
            <button onClick={useTyped}>입력한 시드 사용</button>
          </Fold>
          <Fold title="고급: 카메라·TV 지연 보정">
            <label className="field">
              관측된 깜빡임 시각에서 빼는 값 (ms)
              <input type="number" inputMode="numeric" value={settings.cameraLatencyMs}
                onChange={(e) => setSettings({ cameraLatencyMs: Number(e.target.value) || 0 })} />
            </label>
          </Fold>
        </>
      )}
    </section>
  );
}
