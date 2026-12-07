import { BEGINNER_PRESET, useStore, type AppMode, type Settings } from '../../state/store';
import { useNav } from '../../state/nav';
import { PROJECT_XS_STARTER } from '../../core/starterTimeline';
import { STARTERS, getStarter } from '../../core/species';
import { ActionBox, Fold, NextButton } from '../ui';
import { Illust } from '../Illust';

export const PREP_ITEMS: { id: string; title: string; detail: string; optional?: boolean }[] = [
  {
    id: 'autosave',
    title: '게임 설정에서 자동 저장을 껐다',
    detail: '자동 저장이 켜져 있으면 실패한 뒤 게임이 저절로 저장되어, 스타팅을 고르기 전으로 돌아갈 수 없게 될 수 있습니다. 게임 메뉴의 설정에서 자동 저장 항목을 끄세요. (한국어판 메뉴 이름은 실제 화면에서 확인하세요.)',
  },
  {
    id: 'save',
    title: '스타팅을 고르기 전, 주인공 집 2층 방에서 저장했다',
    detail: '실패할 때마다 게임을 다시 켜서 이 저장 지점에서 시작합니다. 2단계 눈 분석도 이 방에서 합니다 (원본 도구 Project_Xs의 스타팅용 설정과 같은 장소).',
  },
  {
    id: 'stand',
    title: '아이폰을 거치대에 고정하고 TV를 정면에서 찍는다',
    detail: '캐릭터 얼굴이 크게 보이도록 TV에 가깝게 두세요. 손으로 들고 찍으면 흔들림 때문에 깜빡임이 잘못 잡힙니다. TV는 ‘게임 모드’를 권장합니다. 화면에 조명이 비치지 않게 각도를 조절하세요.',
  },
  {
    id: 'sound',
    title: '무음 스위치를 끄고 소리를 키웠다',
    detail: '아이폰 옆면 무음 스위치가 켜져 있으면 삐 소리가 나지 않습니다. 블루투스 이어폰은 소리가 늦게 들릴 수 있어 권장하지 않습니다.',
  },
  {
    id: 'lock',
    title: '자동 잠금 ‘안 함’, 저전력 모드 끔',
    detail: '설정 › 디스플레이 및 밝기 › 자동 잠금 › 안 함. 측정 중 화면이 꺼지면 카메라가 멈춥니다. 저전력 모드에서는 카메라 프레임이 줄어듭니다.',
  },
  {
    id: 'home',
    title: '(권장) Safari 공유 › 홈 화면에 추가',
    detail: '앱처럼 전체 화면으로 열리고, 인터넷이 없어도 열립니다. 처음 열 때 카메라 권한을 다시 물을 수 있습니다.',
    optional: true,
  },
];

/** Alerts on and the timeline structure is Project_Xs' (advance_delay_2 may differ after calibration). */
export function presetApplied(s: Settings): boolean {
  const t = s.timeline;
  const d = PROJECT_XS_STARTER;
  return s.sound && s.flash && t.advanceDelay1 === d.advanceDelay1 && t.press2Event === d.press2Event && t.npc === d.npc;
}

function delaysChanged(s: Settings): boolean {
  const t = s.timeline;
  const d = PROJECT_XS_STARTER;
  return (Object.keys(d) as (keyof typeof d)[]).some((k) => t[k] !== d[k]) || s.inputLeadMs !== 0;
}

function prepCount(s: Settings) {
  const req = PREP_ITEMS.filter((p) => !p.optional);
  return { done: req.filter((p) => s.prep[p.id]).length, total: req.length };
}

export function PrepGuide() {
  const { settings } = useStore();
  const { done, total } = prepCount(settings);
  const beginner = settings.mode === 'beginner';
  return (
    <ActionBox
      tone={done === total ? 'ok' : 'progress'}
      doNow={[
        { text: '아래 체크리스트를 하나씩 확인하고 체크하세요.' },
        ...(beginner ? [{ text: <>처음이라면 <b>‘추천 설정 적용’</b>을 누르세요.</> }] : []),
      ]}
      dont={[
        { text: '스타팅 포켓몬을 고르기 전 저장을 빠뜨리지 마세요.' },
        { text: '아이폰을 손으로 들고 찍지 마세요.' },
      ]}
      success={[
        { text: `체크리스트 ${done} / ${total} 완료`, done: done === total },
        ...(beginner ? [{ text: '추천 설정 적용됨', done: presetApplied(settings) }] : []),
      ]}
    />
  );
}

export function PrepStep() {
  const { settings, setSettings } = useStore();
  const { go } = useNav();
  const beginner = settings.mode === 'beginner';
  const { done, total } = prepCount(settings);
  const starter = getStarter(settings.starterId);
  const setMode = (mode: AppMode) => setSettings({ mode });
  const applied = presetApplied(settings);
  return (
    <section>
      <div className="seg big-seg" role="radiogroup" aria-label="모드">
        <button className={beginner ? 'on' : ''} onClick={() => setMode('beginner')}>🔰 초보자 모드</button>
        <button className={!beginner ? 'on' : ''} onClick={() => setMode('advanced')}>⚙️ 고급 모드</button>
      </div>

      <div className={`card preset ${applied ? 'ok-card' : ''}`}>
        <h3>처음에는 이 설정으로 시작하세요</h3>
        <ul className="presetlist">
          <li>목표 포켓몬: <b>모부기</b>{starter.id !== 'turtwig' && <span className="muted"> (지금은 {starter.nameKo} 선택됨)</span>}</li>
          <li>이로치만 노리기 {beginner ? '(초보자 모드는 자동)' : ''}</li>
          <li>성격·개체값 조건: <b>끔</b> {beginner ? '' : '(고급 모드에서 3단계 ‘목표 직접 고르기’로 설정)'}</li>
          <li>지연값: 1차 {PROJECT_XS_STARTER.advanceDelay1} · 2차 {PROJECT_XS_STARTER.advanceDelay2} <span className="muted">(Project_Xs 기본값 — 실제 스위치 검증 필요)</span></li>
          <li>알림음 <b>켬</b> · 화면 플래시 <b>켬</b></li>
        </ul>
        {applied && settings.timeline.advanceDelay2 !== PROJECT_XS_STARTER.advanceDelay2 && (
          <p className="ok-text">결과 보정이 반영된 2차 지연값 {settings.timeline.advanceDelay2}을 쓰고 있습니다.</p>
        )}
        <button className={`big ${applied ? '' : 'primary'}`} onClick={() => {
          if (delaysChanged(settings) && !confirm('결과 보정이나 직접 바꾼 지연값이 기본값으로 돌아갑니다. 계속할까요?')) return;
          setSettings({ ...BEGINNER_PRESET });
        }}>
          {applied ? '추천 설정 적용됨 ✓' : '추천 설정 적용'}
        </button>
      </div>

      <h3>준비 체크리스트 <span className="muted">({done}/{total})</span></h3>
      <ul className="checklist">
        {PREP_ITEMS.map((p) => (
          <li key={p.id} className={settings.prep[p.id] ? 'done' : ''}>
            <label className="bigcheck">
              <input type="checkbox" checked={!!settings.prep[p.id]}
                onChange={(e) => setSettings({ prep: { ...settings.prep, [p.id]: e.target.checked } })} />
              <span>{p.title}</span>
            </label>
            <Fold title="자세히 보기">
              <p>{p.detail}</p>
            </Fold>
          </li>
        ))}
      </ul>
      <Illust kind="tvphone" />

      {!beginner && (
        <div className="field">
          목표 스타팅
          <div className="seg">
            {STARTERS.map((s) => (
              <button key={s.id} className={settings.starterId === s.id ? 'on' : ''} onClick={() => setSettings({ starterId: s.id })}>{s.nameKo}</button>
            ))}
          </div>
        </div>
      )}
      {beginner && (
        <Fold title="모부기 말고 다른 스타팅을 노리고 싶어요">
          <p>불꽃숭이·팽도리도 같은 방법으로 계산됩니다 (PokeFinder와 계산 결과 일치 확인).</p>
          <div className="seg">
            {STARTERS.map((s) => (
              <button key={s.id} className={settings.starterId === s.id ? 'on' : ''} onClick={() => setSettings({ starterId: s.id })}>{s.nameKo}</button>
            ))}
          </div>
        </Fold>
      )}

      <NextButton onClick={() => go('eye')}>
        {done === total ? '다음: 2단계 눈 분석 →' : `체크 ${total - done}개 남음 · 그래도 2단계로 →`}
      </NextButton>
    </section>
  );
}
