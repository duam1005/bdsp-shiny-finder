import { useStore } from '../state/store';
import { counterAt } from '../core/starterTimeline';
import { toHex32 } from '../core/xorshift';
import { useNow } from '../lib/useNow';

export function StatusBar() {
  const { session, settings } = useStore();
  const now = useNow(!!session.anchor, 50);
  const { seed, anchor, target } = session;
  const cfg = { ...settings.timeline, npc: anchor?.npc ?? settings.timeline.npc };
  const current = anchor ? counterAt(anchor.anchor, cfg, now) : null;
  const remaining = target && current !== null ? target.advances - current : null;
  let conf: { label: string; cls: string };
  if (!seed) conf = { label: '시드 없음', cls: 'muted' };
  else if (!anchor) conf = { label: '위치 추적 안 함', cls: 'warn' };
  else if (anchor.matches !== undefined && anchor.matches > 1) conf = { label: `다시 찾기 후보 ${anchor.matches}개 — 낮음`, cls: 'bad' };
  else if (anchor.source === 'lake') conf = { label: '다시 찾기 후보 1개 — 높음', cls: 'ok' };
  else conf = { label: '시드 검증 통과', cls: 'ok' };
  return (
    <div className="statusbar" role="status">
      <div>
        <span className="k">시드</span>
        <span className="v mono">{seed ? `${toHex32(seed.state[0])}…${toHex32(seed.state[3])}` : '—'}</span>
      </div>
      <div>
        <span className="k">현재 난수</span>
        <span className="v mono">{current ?? '—'}</span>
      </div>
      <div>
        <span className="k">목표</span>
        <span className="v mono">{target?.advances ?? '—'}</span>
      </div>
      <div>
        <span className="k">남은 난수</span>
        <span className="v mono">{remaining ?? '—'}</span>
      </div>
      <div className={`conf ${conf.cls}`}>{conf.label}</div>
    </div>
  );
}
