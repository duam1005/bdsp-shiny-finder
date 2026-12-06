import { useEffect, useState } from 'react';
import { logAll, logClear, type LogEntry } from '../lib/db';
import { useStore } from '../state/store';

export function LogPanel() {
  const { settings, session, resetSession } = useStore();
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const refresh = () => void logAll().then((l) => setLogs(l.reverse())).catch(() => {});
  useEffect(refresh, []);

  const exportJson = async () => {
    const all = await logAll();
    const data = {
      app: 'bdsp-shiny-finder',
      version: __APP_VERSION__,
      exportedAt: new Date().toISOString(),
      settings: { ...settings, template: settings.template ? { w: settings.template.w, h: settings.template.h } : null },
      session,
      logs: all,
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const name = `bdsp-rng-log-${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    const file = new File([blob], name, { type: 'application/json' });
    const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      try {
        await nav.share({ files: [file], title: name });
        return;
      } catch {
        /* user cancelled — fall back to download */
      }
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  return (
    <section>
      <h2>분석 로그</h2>
      <div className="row">
        <button className="big primary" onClick={() => void exportJson()}>JSON 내보내기</button>
        <button className="big" onClick={refresh}>새로고침</button>
      </div>
      <div className="row">
        <button className="danger" onClick={() => { if (confirm('로그를 모두 지울까요?')) void logClear().then(refresh); }}>로그 삭제</button>
        <button className="danger" onClick={() => { if (confirm('시드·목표·타임라인을 초기화할까요? (설정은 유지)')) resetSession(); }}>세션 초기화</button>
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
