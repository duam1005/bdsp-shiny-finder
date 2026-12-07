import { MiniGraph } from './Illust';
import { Fold } from './ui';

const ITEMS: { ok: boolean; icon: string; title: string; desc: string; graph: 'single' | 'double' | 'long' | 'noisy'; action: string }[] = [
  {
    ok: true, icon: '😌', title: '정상: 눈 한 번 깜빡임', graph: 'single',
    desc: '눈이 아주 잠깐 한 번 감겼다 뜹니다. 그래프가 짧게 한 번 기준선 아래로 내려갑니다.',
    action: '그대로 두세요. 앱이 ‘한 번’으로 기록합니다.',
  },
  {
    ok: true, icon: '😌😌', title: '정상: 눈 두 번 깜빡임', graph: 'double',
    desc: '짧은 깜빡임이 거의 붙어서 두 번 나옵니다. 그래프가 짧게 두 번 내려갑니다.',
    action: '그대로 두세요. 앱이 ‘두 번’으로 기록합니다. 한 번/두 번 구분이 계산에 쓰입니다.',
  },
  {
    ok: false, icon: '🙆', title: '비정상: 기지개', graph: 'long',
    desc: '팔을 올리며 몸이 움직여 눈이 네모 밖으로 나가거나 오래 가려집니다. 그래프가 오래 내려가 있습니다.',
    action: '앱이 0.6초 넘게 눈이 안 보이면 대기 모션으로 보고 그 구간을 자동으로 뺍니다. 빨간 경고가 자주 뜨면 측정을 멈추고, 캐릭터를 잠깐 움직였다가 다시 가만히 세운 뒤 처음부터 측정하세요.',
  },
  {
    ok: false, icon: '🧎', title: '비정상: 다리 만지기', graph: 'long',
    desc: '몸을 숙여 얼굴 위치가 바뀝니다. 눈이 네모에서 벗어납니다.',
    action: '기지개와 같습니다. 이 경우에는 분석을 멈추고 자세가 돌아온 뒤 처음부터 다시 측정하세요.',
  },
  {
    ok: false, icon: '↔️', title: '비정상: 얼굴이 크게 움직임', graph: 'long',
    desc: '고개를 돌리거나 캐릭터가 움직여 눈이 네모 밖으로 나갑니다. 몇 초 이상 이어지면 ‘눈 영역에서 벗어났습니다’ 경고가 뜹니다.',
    action: '측정을 멈추고, 캐릭터가 정면으로 가만히 선 상태에서 네모를 다시 그리고 기준 이미지를 다시 저장하세요.',
  },
  {
    ok: false, icon: '📳', title: '비정상: 카메라 흔들림', graph: 'noisy',
    desc: '아이폰이나 거치대가 흔들리면 그래프가 들쭉날쭉해지고 깜빡임이 아닌 것도 깜빡임으로 잡힐 수 있습니다.',
    action: '‘카메라가 흔들립니다’ 경고가 뜨면 측정을 멈추고 거치대를 단단히 고정한 뒤 처음부터 측정하세요. 측정 중에는 아이폰을 만지지 마세요.',
  },
];

export function BlinkHelp() {
  return (
    <section>
      <h2>눈 깜빡임 vs 대기 모션 구분법</h2>
      <p>그림의 선은 앱이 보는 ‘눈 일치도’입니다. 노란 점선(판정 기준)보다 아래로 내려가면 눈이 안 보이는 상태입니다. <b>짧게 내려가면 깜빡임, 오래 내려가 있으면 깜빡임이 아닙니다.</b></p>
      <div className="blinkhelp">
        {ITEMS.map((it) => (
          <div key={it.title} className={`bh-card ${it.ok ? 'ok' : 'bad'}`}>
            <div className="bh-head">
              <span className="bh-icon" aria-hidden>{it.icon}</span>
              <b>{it.title}</b>
              <span className={`bh-tag ${it.ok ? 'ok' : 'bad'}`}>{it.ok ? '측정 OK' : '측정 방해'}</span>
            </div>
            <MiniGraph kind={it.graph} />
            <p>{it.desc}</p>
            <p className={it.ok ? 'ok-text' : 'bh-action'}>{it.ok ? '✅ ' : '⛔ '}{it.action}</p>
          </div>
        ))}
      </div>
      <Fold title="앱이 자동으로 하는 일 (자세히)">
        <ul>
          <li>눈이 0.6초 넘게 계속 안 보이면 깜빡임이 아니라고 판단하고, 그 구간에서 잡힌 기록을 지운 뒤 눈이 다시 0.3초 보일 때까지 세지 않습니다.</li>
          <li>그 직후 기록은 ‘확인 필요’로 표시해서, 계산이 맞지 않으면 자동 보정이 그 기록을 먼저 의심하게 합니다.</li>
          <li>그래도 모든 기록이 서로 맞지 않으면 시드를 내놓지 않습니다. 틀린 시드를 보여 주는 것보다 다시 측정하는 편이 낫기 때문입니다.</li>
          <li>0.6초 기준은 깜빡임(아주 짧음)과 대기 모션(1초 이상)을 나누기 위한 값으로, 실제 스위치 화면에서 아직 조정하지 못했습니다.</li>
        </ul>
      </Fold>
    </section>
  );
}
