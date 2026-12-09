import { RESET_INFO, type ResetScope } from '../core/recovery';
import { usePlanner } from '../state/planner';
import { useConfirm } from './ConfirmDialog';

const ORDER: ResetScope[] = ['timer', 'target', 'reident', 'blinks', 'seed', 'camera', 'all'];

/** Granular resets. Each one first shows what is deleted and what is kept. */
export function ResetMenu({ onDone }: { onDone?: (s: ResetScope) => void }) {
  const planner = usePlanner();
  const confirm = useConfirm();
  const pick = async (s: ResetScope) => {
    const info = RESET_INFO[s];
    const ok = await confirm({ title: `${info.label}할까요?`, list: info, ok: info.label.replace(/ 초기화$/, '') + ' 초기화' });
    if (!ok) return;
    planner.applyReset(s);
    onDone?.(s);
  };
  return (
    <div className="resetmenu">
      {ORDER.map((s) => (
        <button key={s} className={`big ${s === 'all' || s === 'seed' ? 'danger' : ''}`} data-reset={s} onClick={() => void pick(s)}>
          {RESET_INFO[s].label}
        </button>
      ))}
    </div>
  );
}
