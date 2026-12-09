import { useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { getStarter } from '../core/species';
import { pressToGeneration } from '../core/starterTimeline';
import { TIMING_STEPS } from '../content/timingScenes';
import { TimingScene } from './TimingScene';
import { Fold } from './ui';

export function AButtonGuide() {
  const { settings } = useStore();
  const starter = getStarter(settings.starterId);
  const cfg = settings.timeline;
  const [migrated, setMigrated] = useState(false);
  useEffect(() => {
    try {
      setMigrated(localStorage.getItem('bdsp-box-migrate-note') === '1');
    } catch {
      /* ignore */
    }
  }, []);
  return (
    <section>
      <h2>언제 A 버튼을 누르나요?</h2>
      <p>정확한 타이밍이 필요한 A는 <b>딱 두 번</b>(1차 A, 2차 A)입니다. 둘 다 <b>3·2·1 짧은 삐 소리 뒤 긴 삐 소리</b>에 맞춰 누르세요. 마지막 스타팅 선택 확정은 <b>2차 A와 다른 과정</b>이고 카운트다운이 없습니다.</p>

      <ol className="flow-list">
        {TIMING_STEPS.map((s) => (
          <li key={s.id} className={`flow-${s.role}`}>
            <b>{s.title}</b> — {s.action}
          </li>
        ))}
      </ol>

      {migrated && (
        <div className="alert warn">
          <b>⚠️ 사진을 다시 등록해 주세요</b>
          <span>이전 버전에서 ‘1차 A’·‘2차 A’ 칸에 넣은 사진은 장면 구분이 바뀌어 지웠습니다. 이전 버전은 2차 A를 찌르꼬 장면으로 잘못 안내했습니다. 호수 대사 창 사진과 스타팅 선택 사진은 그대로 옮겼습니다.</span>
          <button className="link" onClick={() => {
            try { localStorage.removeItem('bdsp-box-migrate-note'); } catch { /* ignore */ }
            setMigrated(false);
          }}>확인</button>
        </div>
      )}

      <div className="alert info">
        <b>👁 측정 장면과 1차 A는 같은 대사 창입니다</b>
        <span>3단계에서 용식의 깜빡임을 잴 때는 <b>절대 누르지 않고</b>, 4단계 카운트다운의 첫 번째 긴 삐 소리에 같은 창에서 1차 A를 누릅니다. 그래서 두 카드의 사진이 같습니다.</span>
      </div>

      {TIMING_STEPS.map((s) => (
        <div key={s.id} className={`abtn-card ${s.role === 'untimed' ? 'final' : ''}`}>
          <TimingScene step={s.id} starter={starter.nameKo} editable />
        </div>
      ))}

      <div className="alert warn">
        <b>⚠️ 실제 스위치 검증 필요</b>
        <span>
          순서는 원본 도구 Project_Xs의 starter.py 출력(1차 A 전: “다음 대사 I heard them say professor…”, 1차 A 직후: “다음 대사 What's going on?!”)을 기준으로 정리했습니다.
          한국어판 대사 문구, 1차 A와 ‘박사’ 대사 창 사이에 다른 창이 있는지, 스타팅 선택 시점이 결과에 영향이 없는지는 이 앱으로 아직 확인하지 못했습니다.
        </span>
      </div>
      <Fold title="계산 엔진과 같은 기준인가요? (자세히)">
        <ul>
          <li>앱의 타이밍 계산은 <b>정확히 두 번</b>의 A 시각을 냅니다. 1차 A는 용식·주인공 깜빡임 주기({cfg.tickPeriod}초)에 맞춘 시각이고, 2차 A는 1차 A 뒤 찌르꼬 2마리의 깜빡임 중 {cfg.press2Event}번째(짝수 맞춤 시 다음 번째)입니다.</li>
          <li>1차 A 뒤 다음 대사 창까지 소비: {cfg.advanceDelay1} · 2차 A 뒤 소비: {cfg.advanceDelay2} · 1차 A부터 생성까지 합계: {pressToGeneration(cfg)} (+2차 A를 늦은 깜빡임에 누르면 +1).</li>
          <li>스타팅 선택 확정은 계산에 별도 시각이 없습니다. 원본 GUI 설정(48)은 선택을 따로 세지 않고, starter.py 예제는 49와 “선택 시 +1” 주석을 씁니다. 이 차이는 결과 입력의 <b>지연 보정</b>으로 맞춥니다.</li>
        </ul>
      </Fold>
    </section>
  );
}
