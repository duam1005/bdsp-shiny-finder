import { BEGINNER_PRESET, useStore } from '../state/store';
import { TimelineSettings } from './TimelineSettings';
import { Fold } from './ui';
import { ResetMenu } from './ResetMenu';
import { useConfirm } from './ConfirmDialog';

export function SettingsPanel({ onReplayIntro }: { onReplayIntro: () => void }) {
  const { settings, setSettings } = useStore();
  const ask = useConfirm();
  const adv = settings.mode === 'advanced';
  return (
    <section>
      <h2>설정</h2>
      <div className="field">
        모드
        <div className="seg big-seg">
          <button className={!adv ? 'on' : ''} onClick={() => setSettings({ mode: 'beginner' })}>🔰 초보자</button>
          <button className={adv ? 'on' : ''} onClick={() => setSettings({ mode: 'advanced' })}>⚙️ 고급</button>
        </div>
        <p className="muted small">
          {adv
            ? '고급: 성격·개체값·성별 조건으로 목표를 직접 고르고, 지연값·로그·기록 목록을 자세히 봅니다.'
            : '초보자: 이로치만 노리고, 다시 찾기가 끝나면 가장 가까운 이로치를 자동으로 고릅니다.'}
        </p>
      </div>
      <label className="bigcheck">
        <input type="checkbox" checked={settings.sound} onChange={(e) => setSettings({ sound: e.target.checked })} />
        <span>🔔 알림음 (3·2·1 짧은 삐 + 긴 삐)</span>
      </label>
      <label className="bigcheck">
        <input type="checkbox" checked={settings.flash} onChange={(e) => setSettings({ flash: e.target.checked })} />
        <span>⚡ 누를 순간 화면 번쩍임</span>
      </label>
      <div className="row">
        <button className="big" onClick={onReplayIntro}>처음 안내 다시 보기</button>
        <button className="big" onClick={() => {
          if (confirm('알림·지연값을 추천 설정으로 되돌릴까요? 결과 보정으로 바뀐 지연값도 기본값이 됩니다.')) setSettings({ ...BEGINNER_PRESET });
        }}>추천 설정으로 되돌리기</button>
      </div>
      <h3>초기화</h3>
      <p className="muted small">필요한 것만 골라서 지우세요. 누르면 무엇이 지워지고 무엇이 남는지 먼저 보여 줍니다.</p>
      <ResetMenu />
      <div className="row">
        <button className="danger" onClick={async () => {
          if (await ask({ title: '눈 네모와 기준 이미지를 지울까요?', list: { deletes: ['방(주인공)·호수(용식) 눈 네모', '눈 기준 이미지'], keeps: ['판정 기준값', '시드·다시 찾기·목표', '카메라 설정'] }, ok: '지우기' })) {
            const e = { roi: null, template: null };
            setSettings({ eyes: { room: { ...settings.eyes.room, ...e }, lake: { ...settings.eyes.lake, ...e } } });
          }
        }}>눈 네모 지우기</button>
      </div>
      <Fold title="고급: 지연값 (지연 보정)" open={adv}>
        <TimelineSettings />
      </Fold>
      <Fold title="고급: 카메라·TV 지연 보정">
        <label className="field">
          관측된 깜빡임 시각에서 빼는 값 (ms)
          <input type="number" inputMode="numeric" value={settings.cameraLatencyMs}
            onChange={(e) => setSettings({ cameraLatencyMs: Number(e.target.value) || 0 })} />
        </label>
        <p className="muted small">시드 계산과 다시 찾기는 깜빡임 ‘간격’을 쓰므로 이 값의 영향은 작습니다. 타이밍 계산의 기준 시각에만 영향을 줍니다.</p>
        <p className="muted small">PC 웹캠 모드에서 입력 장치(Camo·Iriun·OBS 등)별로 따로 저장한 ‘영상 지연 보정’ 값이 있으면 그 장치를 쓰는 동안에는 그 값이 이 값 대신 쓰입니다.</p>
      </Fold>
    </section>
  );
}
