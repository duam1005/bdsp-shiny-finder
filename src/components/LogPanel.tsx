import { useEffect, useState } from 'react';
import { logAll, logClear, type LogEntry } from '../lib/db';
import { exportLog } from '../lib/exportLog';
import { useStore } from '../state/store';

export function LogPanel() {
  const { settings, session, resetSession } = useStore();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const refresh = () => void logAll().then((l) => setLogs(l.reverse())).catch(() => {});
  useEffect(refresh, []);

  const exportJson = () => void exportLog(settings, session);

  return (
    <section>
      <h2>기록 (로그)</h2>
      <p className="muted">측정·계산·보정 기록입니다. 실패 원인을 분석할 때 JSON으로 내보내 공유해 주세요.</p>
      <div className="row">
        <button className="big primary" onClick={exportJson}>JSON 내보내기</button>
        <button className="big" onClick={refresh}>새로고침</button>
      </div>
      <div className="row">
        <button className="danger" onClick={() => { if (confirm('로그를 모두 지울까요?')) void logClear().then(refresh); }}>로그 삭제</button>
        <button className="danger" onClick={() => { if (confirm('시드·목표·타이밍 계산을 지울까요? (설정과 결과 기록은 유지)')) resetSession(); }}>진행 상황 초기화</button>
      </div>
      <ul className="loglist">
        {logs.map((l) => (
          <li key={l.id}>
            <span className="mono small">{new Date(l.time).toLocaleTimeString('ko-KR')}</span> <span className="tag">{l.kind}</span> {l.message}
          </li>
        ))}
      </ul>
    </section>
  );
}
