import { logAll } from './db';
import type { Session, Settings } from '../state/store';

/** Export settings + session + all logs as JSON (share sheet on iPhone, download elsewhere). */
export async function exportLog(settings: Settings, session: Session): Promise<boolean> {
  const all = await logAll();
  const eyes = Object.fromEntries(
    Object.entries(settings.eyes).map(([k, e]) => [k, { roi: e.roi, threshold: e.threshold, template: e.template ? { w: e.template.w, h: e.template.h } : null }]),
  );
  const data = {
    app: 'bdsp-shiny-finder',
    version: __APP_VERSION__,
    exportedAt: new Date().toISOString(),
    settings: { ...settings, eyes },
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
      return true;
    } catch {
      /* cancelled — fall back to download */
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
}
