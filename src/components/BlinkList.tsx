import type { BlinkEvent } from '../vision/blinkDetector';

export function BlinkList({ blinks, onRemove, onToggle, disabled }: {
  blinks: BlinkEvent[];
  onRemove: (i: number) => void;
  onToggle: (i: number) => void;
  disabled?: boolean;
}) {
  if (!blinks.length) return <p className="muted">아직 기록된 깜빡임이 없습니다.</p>;
  return (
    <div className="blinklist">
      <table>
        <thead>
          <tr><th>#</th><th>종류</th><th>간격(주기)</th><th>상태</th><th /></tr>
        </thead>
        <tbody>
          {blinks.map((b, i) => (
            <tr key={i} className={b.intervalUncertain || b.typeUncertain ? 'uncertain' : ''}>
              <td>{i + 1}</td>
              <td>
                <button className="mini" disabled={disabled} onClick={() => onToggle(i)} title="유형 전환">
                  {b.type ? '두 번' : '한 번'}
                </button>
              </td>
              <td className="mono">{i === 0 ? '(시작)' : `${b.interval} (${b.rawInterval.toFixed(2)})`}</td>
              <td>
                {b.intervalUncertain && <span className="tag warn">간격?</span>}
                {b.typeUncertain && <span className="tag warn">유형?</span>}
                {b.afterMotion && <span className="tag warn">대기 모션 뒤</span>}
              </td>
              <td>
                <button className="mini danger" disabled={disabled} onClick={() => onRemove(i)} aria-label={`${i + 1}번 삭제`}>
                  삭제
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
