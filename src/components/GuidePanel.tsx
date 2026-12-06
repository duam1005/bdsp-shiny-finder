import { VERIFICATION } from '../core/verification';

export function GuidePanel({ go }: { go: (tab: string) => void }) {
  return (
    <section>
      <h2>사용 가이드 — 이로치 모부기 (MVP)</h2>
      <div className="card warn-card">
        <b>먼저 읽어 주세요.</b> 이 앱의 계산 엔진은 원본 Project_Xs·PokeFinder와 같은 결과가 나오는지 자동 테스트로 확인했지만,
        <b> 실제 닌텐도 스위치에서의 성공은 아직 이 프로젝트가 직접 검증하지 못했습니다.</b> 지연값(41/48 등)은 Project_Xs 커뮤니티 값입니다.
        첫 시도에서 빗나가면 ‘결과’ 탭으로 오차를 보정하세요. 가짜·예시 시드는 절대 표시하지 않으며, 검증을 통과한 값만 보여 줍니다.
      </div>
      <h3>준비물</h3>
      <ul>
        <li>순정 닌텐도 스위치 + BDSP (새 게임, 스타팅을 고르기 전 세이브)</li>
        <li>아이폰 + 거치대 (TV를 정면으로 고정 촬영). Safari로 이 페이지를 열고 <b>공유 › 홈 화면에 추가</b>하면 앱처럼 쓸 수 있습니다.</li>
        <li>조용한 환경 또는 이어폰 (알림음)</li>
      </ul>
      <h3>순서</h3>
      <ol className="steps">
        <li><button className="link" onClick={() => go('camera')}>카메라</button> 탭: 카메라를 켜고 주인공 눈 영역을 드래그 → 눈 뜬 상태에서 템플릿 저장.</li>
        <li><button className="link" onClick={() => go('seed')}>시드</button> 탭: 주인공 방에서 가만히 서서 깜빡임 40회 측정 → ‘시드 계산’. 깜빡임을 하나도 놓치지 않아야 합니다(놓치거나 오검출되면 자동 보정을 시도하고, 그래도 실패하면 표에서 지우고 다시 계산).</li>
        <li><button className="link" onClick={() => go('target')}>목표</button> 탭: 모부기 + ‘이로치만’으로 검색 → 대기 시간이 적당한 난수를 선택.</li>
        <li>게임을 진행해 용식과 마음호수로 이동. 대화 장면에서 <button className="link" onClick={() => go('timeline')}>타임라인</button> 탭의 재식별 측정 (용식의 눈, 카메라 눈 영역을 용식 눈으로 다시 지정·템플릿 저장).</li>
        <li>‘목표에 맞춰 계산’ → ‘소리 알림 켜기’. 1차 A(대사 넘기기)와 2차 A(찌르꼬 등장 후)를 긴 삐 소리에 맞춰 누르세요.</li>
        <li>스타팅으로 모부기를 고른 뒤 결과를 <button className="link" onClick={() => go('result')}>결과</button> 탭에 입력해 오차를 확인·보정합니다.</li>
      </ol>
      <h3>용어</h3>
      <ul>
        <li><b>시드</b>: 게임 난수 생성기(Xorshift128)의 내부 상태 32비트×4.</li>
        <li><b>난수(소비 수)</b>: 시드부터 난수를 몇 번 뽑았는지. PokeFinder의 Advances와 같은 의미.</li>
        <li><b>틱</b>: 캐릭터가 깜빡일지 결정하는 주기(약 1.018초). 캐릭터 1명당 매 틱 난수 1개 소비.</li>
        <li><b>신뢰도</b>: 재식별 후보가 1개면 높음, 여러 개면 낮음(더 측정 필요).</li>
      </ul>
      <h3>검증 현황</h3>
      <table className="verif">
        <thead><tr><th>기능</th><th>계산 검증</th><th>실기(스위치)</th></tr></thead>
        <tbody>
          {VERIFICATION.map((v) => (
            <tr key={v.feature}>
              <td>{v.feature}</td>
              <td className={v.calc === 'pass' ? 'ok-text' : 'muted'}>{v.calc === 'pass' ? '통과' : v.calc === 'n/a' ? '부분' : '없음'} <span className="small muted">{v.calcNote}</span></td>
              <td className="warn-text">{v.hardware === 'verified' ? '확인' : '미검증'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>출처와 라이선스</h3>
      <p className="small">
        알고리즘은 Project_Xs(MIT, niart120·Lincoln-LM·papajefe), PokeFinder(GPL-3.0, Admiral-Fish 외), PokemonRNGTools(GPL-3.0, ShinySylveon04 외)를
        분석·이식했습니다. 이 앱도 GPL-3.0-or-later로 배포됩니다. 포켓몬스터는 Nintendo·Creatures·GAME FREAK의 상표이며 이 앱은 비공식 도구입니다.
      </p>
    </section>
  );
}
