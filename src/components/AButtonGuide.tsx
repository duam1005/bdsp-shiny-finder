import { useStore } from '../state/store';
import { getStarter } from '../core/species';
import { MockScreen } from './Illust';
import { Fold } from './ui';

export function AButtonGuide() {
  const { settings } = useStore();
  const starter = getStarter(settings.starterId);
  return (
    <section>
      <h2>언제 A 버튼을 누르나요?</h2>
      <p>정확한 타이밍이 필요한 A는 <b>딱 두 번</b>입니다. 둘 다 <b>3·2·1 짧은 삐 소리 뒤 긴 삐 소리</b>에 맞춰 누르세요. 그 순간 화면도 번쩍이고 ‘지금 누르세요!’가 뜹니다.</p>

      <div className="abtn-card">
        <div className="abtn-no">1차 A</div>
        <dl>
          <dt>어디서?</dt>
          <dd>마음호수 — 용식과 대화하는 장면. 3단계에서 다시 찾기를 한 바로 그 대사 창입니다.</dd>
          <dt>무엇을 보고?</dt>
          <dd>대사 창을 넘기지 않고 기다리다가 카운트다운이 0이 되는 순간. 누르면 다음 대사(영문판 기준 “I heard them say professor…”)가 나옵니다.</dd>
        </dl>
        <MockScreen scene="마음호수 · 용식과 대화" line="(다시 찾기를 한 대사 창에서 대기)" badge="🔔 긴 삐 소리 = 지금 누르세요" />
      </div>

      <div className="abtn-card">
        <div className="abtn-no">2차 A</div>
        <dl>
          <dt>어디서?</dt>
          <dd>1차 A 뒤 찌르꼬 2마리가 나타나는 장면의 대사 창 (원본 도구 영문 표기: “What's going on?!” 부근).</dd>
          <dt>무엇을 보고?</dt>
          <dd>대사 창에서 기다리다가 두 번째 카운트다운의 긴 삐 소리에 누릅니다. 앱은 찌르꼬가 깜빡이는 시점(난수 소비)을 계산해 이 알림 시각을 정합니다.</dd>
        </dl>
        <MockScreen scene="찌르꼬 등장 장면" line="(대사 창에서 대기)" badge="🔔 긴 삐 소리 = 지금 누르세요" />
      </div>

      <div className="abtn-card final">
        <div className="abtn-no">마지막</div>
        <dl>
          <dt>어디서?</dt>
          <dd>가방에서 스타팅을 고르는 화면 → “○○로 하겠습니까?” → ‘예’.</dd>
          <dt>무엇을 보고?</dt>
          <dd>
            반드시 <b>{starter.nameKo}</b>를 고르고 ‘예’를 눌러 확정하세요. 원본 도구(Project_Xs)의 계산에서는 2차 A 뒤 난수 소비를 고정값({settings.timeline.advanceDelay2})으로 처리하므로,
            이 선택은 서두를 필요가 없습니다. 다만 여기서 고른 포켓몬을 받게 되므로, 다른 포켓몬을 고르지 않도록 주의하세요.
          </dd>
        </dl>
        <MockScreen scene="스타팅 선택" line={`${starter.nameKo}로 하겠습니까?  ▶ 예 / 아니요`} badge="⏱ 타이밍 상관없음 (원본 계산 기준)" />
      </div>

      <div className="alert warn">
        <b>⚠️ 실제 스위치 검증 필요</b>
        <span>장면 이름과 대사는 원본 도구의 영문판 설명을 기준으로 정리했습니다. 한국어판에서 정확히 어느 대사 창인지, 그리고 마지막 선택 타이밍이 정말 상관없는지는 아직 이 앱으로 확인하지 못했습니다.</span>
      </div>
      <Fold title="왜 두 번만 정확해야 하나요? (자세히)">
        <p>1차 A를 누르는 순간 이후에는 주인공·용식의 깜빡임 대신 찌르꼬의 깜빡임이 난수를 씁니다. 2차 A는 찌르꼬가 몇 번째 깜빡일 때 누르느냐로 난수 위치가 정해집니다. 두 시점이 정해지면 그 뒤에 쓰이는 난수 개수는 원본 도구 기준으로 고정입니다.</p>
      </Fold>
    </section>
  );
}
