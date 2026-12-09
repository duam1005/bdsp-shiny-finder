import { useState, type ReactNode } from 'react';
import { BEGINNER_PRESET, useStore, type AppMode } from '../state/store';
import { Illust, type IllustKind } from './Illust';

interface Card {
  illust: IllustKind;
  title: string;
  lead: ReactNode;
  detail: ReactNode;
}

const CARDS: Card[] = [
  {
    illust: 'welcome',
    title: '이로치 스타팅 도우미',
    lead: '눈 깜빡임을 카메라로 재서, 이로치가 나오는 순간에 A 버튼을 누르도록 알려 주는 앱입니다.',
    detail: (
      <>
        <p>게임 속 캐릭터가 눈을 깜빡이는 타이밍은 게임의 난수(무작위 값)로 정해집니다. 깜빡임을 여러 번 보면 그 난수의 상태(‘시드’)를 거꾸로 계산할 수 있고, 시드를 알면 언제 이로치가 나오는지 미리 알 수 있습니다.</p>
        <p>준비물: 순정 닌텐도 스위치 + BDSP, 아이폰, 아이폰 거치대.</p>
      </>
    ),
  },
  {
    illust: 'autosave',
    title: '① 자동 저장을 끄세요',
    lead: '실패해도 다시 시작할 수 있게, 게임 설정에서 자동 저장을 끕니다.',
    detail: (
      <p>자동 저장이 켜져 있으면 실패한 뒤 게임이 저절로 저장되어, 스타팅을 고르기 전으로 돌아갈 수 없게 될 수 있습니다. 게임 메뉴의 설정에서 자동 저장 항목을 끄세요. <span className="muted">(한국어판 메뉴 이름은 실제 화면에서 확인하세요.)</span></p>
    ),
  },
  {
    illust: 'save',
    title: '② 주인공 방에서 저장',
    lead: '스타팅을 고르기 전에, 주인공 집 2층 방에서 저장해 둡니다. 실패하면 여기서 다시 시작합니다.',
    detail: (
      <p>매 시도마다 게임을 다시 켜서 이 저장 지점에서 시작합니다. 첫 번째 눈 분석도 이 방에서 합니다 (원본 도구 Project_Xs의 스타팅용 설정과 같은 장소).</p>
    ),
  },
  {
    illust: 'eyes',
    title: '③ 눈은 두 번 분석합니다',
    lead: '처음엔 방에서 주인공 눈을 40번, 그다음 마음호수에서 라이벌(용식) 눈을 몇 번 봅니다.',
    detail: (
      <ul>
        <li><b>주인공 방:</b> 가만히 서 있는 주인공의 눈 깜빡임 40번 → 시드 계산 (3~6분)</li>
        <li><b>마음호수:</b> 대화 장면에서 용식의 눈 깜빡임 몇 번 → 지금 위치 다시 찾기 (1~3분)</li>
        <li>아이폰은 거치대에 고정하고 TV를 정면에서 찍습니다. 화면의 눈을 손가락으로 네모 그려 지정합니다.</li>
      </ul>
    ),
  },
  {
    illust: 'idle',
    title: '④ 대기 모션은 깜빡임이 아닙니다',
    lead: '가만히 있으면 캐릭터가 기지개를 켜거나 다리를 만질 수 있어요. 그건 깜빡임이 아닙니다.',
    detail: (
      <>
        <p>깜빡임은 눈이 아주 잠깐 감기는 것입니다(두 번 깜빡임도 짧게 두 번). 기지개·다리 만지기·고개 움직임처럼 <b>0.6초 넘게</b> 눈이 안 보이면, 앱이 대기 모션으로 판단해 그 구간을 자동으로 빼고 빨간 경고를 띄웁니다.</p>
        <p>대기 모션 중에는 측정을 시작하지 마세요. 경고가 자주 뜨면 측정을 멈추고 처음부터 다시 하세요.</p>
      </>
    ),
  },
  {
    illust: 'abutton',
    title: '⑤ A 버튼은 두 번, 삐 소리에',
    lead: '3·2·1 짧은 삐 소리 뒤 ‘긴 삐 소리’가 나는 순간 A를 누릅니다. 화면도 번쩍입니다.',
    detail: (
      <ul>
        <li><b>1차 A:</b> 마음호수에서 용식과 대화 중, 다시 찾기를 한 바로 그 대사 창에서</li>
        <li><b>2차 A:</b> 1차 A 뒤 나오는 ‘박사’ 이야기 대사 창에서 (찌르꼬는 2차 A 뒤에 나옵니다)</li>
        <li><b>마지막:</b> 2차 A와 다른 과정입니다. 가방에서 목표 포켓몬을 고르고 ‘예’. 카운트다운이 없습니다 (원본 도구 계산 기준, 실기 미검증).</li>
      </ul>
    ),
  },
  {
    illust: 'fail',
    title: '⑥ 실패해도 괜찮아요',
    lead: '빗나가면 받은 포켓몬의 성격과 이로치 여부만 입력하세요. 다음 시도의 타이밍을 앱이 보정합니다.',
    detail: (
      <>
        <p>여러 번 시도하는 것이 정상입니다. 결과를 입력하면 목표에서 얼마나 어긋났는지 계산해 다음 시도에 반영합니다.</p>
        <p className="warn-text"><b>꼭 알아두세요:</b> 계산은 원본 도구(Project_Xs·PokeFinder)와 같은 결과가 나오는지 검증했지만, 이 앱으로 실제 스위치에서 성공한 기록은 아직 없습니다. 지연값(41/48)도 커뮤니티 값입니다.</p>
      </>
    ),
  },
];

export function Onboarding({ onDone }: { onDone: () => void }) {
  const { settings, setSettings } = useStore();
  const [i, setI] = useState(0);
  const [more, setMore] = useState(false);
  const c = CARDS[i];
  const last = i === CARDS.length - 1;
  const go = (n: number) => {
    setI(n);
    setMore(false);
  };
  // the preset is only applied on the very first run, so re-watching the intro never resets calibration
  const pickMode = (mode: AppMode) => setSettings(mode === 'beginner' && !settings.onboardingDone ? { mode, ...BEGINNER_PRESET } : { mode });
  const finish = () => {
    setSettings({ onboardingDone: true });
    onDone();
  };
  return (
    <div className="onboarding" role="dialog" aria-modal="true" aria-label="처음 사용 안내">
      <div className="ob-top">
        <span className="ob-count">{i + 1} / {CARDS.length}</span>
        <button className="link" onClick={finish}>건너뛰기</button>
      </div>
      <div className="ob-dots" aria-hidden>
        {CARDS.map((_, j) => <span key={j} className={j === i ? 'on' : j < i ? 'past' : ''} />)}
      </div>
      <div className="ob-card">
        <Illust kind={c.illust} />
        <h2>{c.title}</h2>
        <p className="ob-lead">{c.lead}</p>
        {more ? <div className="ob-detail">{c.detail}</div> : (
          <button className="link more" onClick={() => setMore(true)}>자세히 보기 ▾</button>
        )}
        {i === 0 && (
          <div className="ob-mode">
            <p><b>어떤 모드로 시작할까요?</b></p>
            <button className={`modebtn ${settings.mode === 'beginner' ? 'on' : ''}`} onClick={() => pickMode('beginner')}>
              <b>🔰 초보자 모드 (추천)</b>
              <span>이로치만 노림 · 설명 많음 · 추천 설정 자동 적용</span>
            </button>
            <button className={`modebtn ${settings.mode === 'advanced' ? 'on' : ''}`} onClick={() => pickMode('advanced')}>
              <b>⚙️ 고급 모드</b>
              <span>성격·개체값·성별 조건, 지연값·로그 상세</span>
            </button>
          </div>
        )}
      </div>
      <div className="ob-nav">
        <button className="big" disabled={i === 0} onClick={() => go(i - 1)}>← 이전</button>
        {last ? (
          <button className="big primary" onClick={finish}>시작하기</button>
        ) : (
          <button className="big primary" onClick={() => go(i + 1)}>다음 →</button>
        )}
      </div>
    </div>
  );
}
