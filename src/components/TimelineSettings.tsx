import { useStore } from '../state/store';
import { pressToGeneration } from '../core/starterTimeline';

/** Advanced: Project_Xs starter timeline values (지연 보정). */
export function TimelineSettings() {
  const { settings, setSettings } = useStore();
  const cfg = settings.timeline;
  const num = (key: keyof typeof cfg, label: string, step = 1) => (
    <label className="field" key={key}>
      {label}
      <input type="number" step={step} inputMode="decimal" value={cfg[key]}
        onChange={(e) => setSettings({ timeline: { ...cfg, [key]: Number(e.target.value) } })} />
    </label>
  );
  return (
    <div>
      <p className="muted small">기본값은 Project_Xs config_starter.json 값입니다. 실제 스위치 검증 전이므로, 직접 바꾸기보다 5단계 결과 입력의 보정을 쓰는 것을 권장합니다.</p>
      {num('advanceDelay1', '1차 A 뒤 지연 (advance_delay)')}
      {num('advanceDelay2', '2차 A 뒤 지연 (advance_delay_2)')}
      {num('press2Event', '2차 A를 누를 찌르꼬 깜빡임 번째 (Project_Xs: 11)')}
      {num('npc', '다시 찾기 때 함께 깜빡이는 다른 캐릭터 수 (용식 = 1)')}
      {num('pokemonNpc', '1차 A 뒤 깜빡이는 포켓몬 수 (찌르꼬 2마리)')}
      {num('tickPeriod', '깜빡임 주기 (초)', 0.001)}
      {num('whiteDelay', '1차 A 뒤 화면 대기 (초)', 0.01)}
      <label className="field">
        입력 선행 보정 (ms) — 알림을 이만큼 일찍 울림 (내 반응 속도만큼)
        <input type="number" inputMode="numeric" value={settings.inputLeadMs} onChange={(e) => setSettings({ inputLeadMs: Number(e.target.value) || 0 })} />
      </label>
      <p className="muted small">1차 A부터 생성까지 고정 소비: {pressToGeneration(cfg)} (2차 A를 한 번 늦은 찌르꼬 깜빡임에 누르면 +1)</p>
    </div>
  );
}
