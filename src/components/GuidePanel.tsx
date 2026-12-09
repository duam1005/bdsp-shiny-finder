import { VERIFICATION } from '../core/verification';
import { useNav } from '../state/nav';
import { Fold } from './ui';

export function GuidePanel() {
  const { go } = useNav();
  const link = (page: Parameters<typeof go>[0], text: string) => <button className="link" onClick={() => go(page)}>{text}</button>;
  return (
    <section>
      <h2>전체 가이드</h2>
      <div className="alert warn">
        <b>⚠️ 먼저 알아두세요</b>
        <span>
          계산 엔진은 원본 도구(Project_Xs·PokeFinder)와 같은 결과가 나오는지 자동 테스트로 확인했습니다(<b>계산 검증 완료</b>).
          하지만 이 앱으로 실제 닌텐도 스위치에서 성공한 기록은 아직 없습니다(<b>실제 스위치 검증 필요</b>). 지연값(41/48)은 커뮤니티 값입니다.
          가짜·예시 시드는 절대 보여 주지 않으며, 검증을 통과한 값만 보여 줍니다.
        </span>
      </div>

      <h3>🚀 초보자 빠른 시작</h3>
      <ol className="steps big-steps">
        <li><b>준비:</b> 자동 저장 끄기 → 주인공 방에서 저장 → 아이폰 거치대 고정 → 무음 해제·자동 잠금 끄기</li>
        <li><b>눈 분석:</b> 방에서 가만히 서서 주인공 눈을 네모로 지정 → 40번 측정 → 시드 자동 계산</li>
        <li><b>장면 이동 / 다시 찾기:</b> 마음호수 대화 장면에서 멈춤 → 용식 눈을 네모로 지정 → 8번 측정 → 목표 자동 선택</li>
        <li><b>카운트다운:</b> ‘알림 켜기’ → 긴 삐 소리에 1차 A(호수 대사 창) → ‘박사’ 대사 창에서 기다렸다가 긴 삐 소리에 2차 A → 찌르꼬 습격 뒤 가방에서 목표 포켓몬 고르고 ‘예’ (선택 확정은 2차 A와 별개)</li>
        <li><b>결과 입력:</b> 이로치였는지·성격 입력 → 빗나갔으면 보정 적용 → 2단계부터 다시</li>
      </ol>

      <h3>🗺 전체 사용 순서</h3>
      <Fold title="1단계 · 준비">
        <ul>
          <li>게임 설정에서 자동 저장을 끕니다 (메뉴 이름은 한국어판에서 확인 필요).</li>
          <li>새 게임으로 시작해, 스타팅을 고르기 전 주인공 집 2층 방에서 저장합니다.</li>
          <li>아이폰을 거치대에 고정하고 TV 정면을 찍습니다. 무음 스위치 끔, 자동 잠금 ‘안 함’, 저전력 모드 끔.</li>
          <li>초보자는 ‘추천 설정 적용’을 누릅니다.</li>
        </ul>
      </Fold>
      <Fold title="2단계 · 눈 분석 (주인공 방)">
        <ul>
          <li>게임을 켜고 방 안에 가만히 섭니다. 메뉴·대사 창은 닫습니다.</li>
          <li>카메라 켜기 → 화면에서 주인공 눈을 드래그해 네모로 감싸기 → 눈을 뜨고 있을 때 ‘눈 기준 이미지 저장’.</li>
          <li>‘깜빡임 측정 시작’ → 40번이 모일 때까지(3~6분) 그대로 둡니다. 끝나면 시드를 자동으로 계산합니다.</li>
          <li>눈 네모와 기준 이미지는 저장되므로 다음 시도에서는 다시 그리지 않아도 됩니다 (카메라 위치가 같다면).</li>
        </ul>
      </Fold>
      <Fold title="3단계 · 장면 이동 / 다시 찾기 (마음호수)">
        <ul>
          <li>평소처럼 게임을 진행해 용식과 마음호수로 갑니다. 이동 중에는 시간 제한이 없습니다.</li>
          <li>호수의 대화 장면에서, 다음 대사가 영문판 기준 “I heard them say professor…”인 대사 창에서 멈춥니다.</li>
          <li>카메라 네모를 용식의 눈에 맞추고 기준 이미지 저장 → ‘다시 찾기 측정 시작’(8번).</li>
          <li>초보자 모드는 위치를 찾으면 가장 가까운 이로치를 자동으로 골라 타이밍을 계산합니다. 고급 모드는 성격·개체값 조건으로 직접 고를 수 있습니다.</li>
        </ul>
      </Fold>
      <Fold title="4단계 · 카운트다운">
        <ul>
          <li>‘카운트다운 시작 (알림 켜기)’을 누릅니다. 아이폰은 버튼을 한 번 눌러야 소리가 납니다.</li>
          <li>3·2·1 짧은 삐 소리 뒤 <b>긴 삐 소리</b>에 1차 A, 다시 긴 삐 소리에 2차 A. 화면에 ‘지금 누르세요!’가 뜹니다.</li>
          <li>가방에서 모부기를 고르고 ‘예’ (서두르지 않아도 됨 — 원본 계산 기준).</li>
        </ul>
      </Fold>
      <Fold title="5단계 · 결과 입력">
        <ul>
          <li>받은 포켓몬의 이로치 여부와 성격(가능하면 성별)을 입력합니다.</li>
          <li>앱이 목표 주변에서 같은 결과를 찾아 얼마나 어긋났는지 알려 줍니다.</li>
          <li>‘보정 적용’을 누르면 다음 시도의 알림 시각이 자동으로 조정됩니다(2차 지연값 변경).</li>
          <li>JSON 기록을 내보내 두면 실패 원인을 분석할 수 있습니다.</li>
        </ul>
      </Fold>

      <h3>👁️ 눈 깜빡임 vs 대기 모션</h3>
      <ul>
        <li><b className="ok-text">정상</b>: 눈이 아주 잠깐 감김(한 번), 짧게 두 번 감김(두 번)</li>
        <li><b className="error">비정상</b>: 기지개, 다리 만지기, 얼굴이 크게 움직임, 카메라 흔들림 — 0.6초 넘게 눈이 안 보이면 앱이 자동으로 빼고 빨간 경고를 띄웁니다.</li>
      </ul>
      {link('blinkHelp', '그림으로 자세히 보기 →')}

      <h3>🅰️ A 버튼 타이밍</h3>
      <ul>
        <li><b>1차 A</b>: 마음호수, 용식과 대화 중인 대사 창(다시 찾기를 한 바로 그 창) → 긴 삐 소리. 누르면 ‘박사’ 이야기 대사 창(영문 “I heard them say professor…”)이 나옴</li>
        <li><b>2차 A</b>: 그 ‘박사’ 이야기 대사 창에서 기다리다가 → 두 번째 긴 삐 소리. 찌르꼬 습격(영문 “What's going on?!”)은 2차 A <b>뒤</b>에 나옴</li>
        <li><b>마지막</b>: 2차 A와 다른 과정. 가방에서 목표 포켓몬 고르고 ‘예’ → 카운트다운 없음 (원본 계산 기준, 실제 스위치 검증 필요)</li>
      </ul>
      {link('aButton', '장면별로 자세히 보기 →')}

      <h3>🔁 실패했을 때</h3>
      <ul>
        <li><b>시드 계산 실패</b>: 깜빡임이 잘못 잡혔습니다. 카메라·눈 네모를 확인하고 처음부터 다시 측정합니다.</li>
        <li><b>다시 찾기 실패·후보 여러 개</b>: 한 번 더 측정합니다. 계속 실패하면 2단계부터.</li>
        <li><b>A 타이밍을 놓침</b>: 카운트다운 화면의 ‘잘못 눌렀어요’를 누르면 상황별 복구 방법을 안내합니다. 1차 A 전이면 타이밍만 다시 계산, 1차 A를 이미 잘못 눌렀거나 2차 A를 놓쳤다면 저장 지점부터 다시 시작(2단계부터).</li>
        <li><b>다른 포켓몬이 나옴</b>: 5단계에 결과를 입력하면 어긋난 만큼 보정합니다. 비슷한 방향으로 반복해서 어긋날 때 보정이 효과적입니다.</li>
      </ul>

      <h3>✅ 검증 현황</h3>
      <table className="verif">
        <thead><tr><th>기능</th><th>계산 검증</th><th>실제 스위치</th></tr></thead>
        <tbody>
          {VERIFICATION.map((v) => (
            <tr key={v.feature}>
              <td>{v.feature}</td>
              <td className={v.calc === 'pass' ? 'ok-text' : 'muted'}>{v.calc === 'pass' ? '완료' : v.calc === 'n/a' ? '부분' : '없음'} <span className="small muted">{v.calcNote}</span></td>
              <td className="warn-text">{v.hardware === 'verified' ? '확인' : '검증 필요'}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>용어</h3>
      <ul className="small">
        <li><b>시드</b>: 게임 난수 생성기의 내부 상태. 이걸 알면 앞으로 나올 난수를 모두 알 수 있습니다.</li>
        <li><b>난수 (번호)</b>: 시드부터 난수를 몇 번 썼는지. PokeFinder의 Advances와 같은 뜻입니다.</li>
        <li><b>다시 찾기</b>: 이미 아는 시드에서 지금 몇 번째 난수인지 다시 알아내는 것 (원래 용어: Reidentify).</li>
        <li><b>타이밍 진행표</b>: A 버튼을 누를 시각을 계산한 표 (원래 용어: Timeline).</li>
        <li><b>지연 보정</b>: 결과를 보고 게임 속 고정 소비량(지연값)을 고치는 것 (원래 용어: Delay Calibration).</li>
      </ul>

      <h3>출처와 라이선스</h3>
      <p className="small">
        알고리즘은 Project_Xs(MIT, niart120·Lincoln-LM·papajefe), PokeFinder(GPL-3.0, Admiral-Fish 외), PokemonRNGTools(GPL-3.0, ShinySylveon04 외)를
        분석·이식했습니다. 이 앱도 GPL-3.0-or-later로 배포됩니다. 포켓몬스터는 Nintendo·Creatures·GAME FREAK의 상표이며 이 앱은 비공식 도구입니다.
      </p>
    </section>
  );
}
