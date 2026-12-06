import { useEffect, useState } from 'react';

/** Keep the screen on while `active` (Screen Wake Lock API: iOS Safari 16.4+). */
export function useWakeLock(active: boolean): 'on' | 'off' | 'unsupported' {
  const supported = typeof navigator !== 'undefined' && 'wakeLock' in navigator;
  const [state, setState] = useState<'on' | 'off'>('off');
  useEffect(() => {
    if (!active || !supported) return;
    let sentinel: WakeLockSentinel | null = null;
    let cancelled = false;
    const acquire = () => {
      navigator.wakeLock
        .request('screen')
        .then((s) => {
          if (cancelled) return void s.release();
          sentinel = s;
          setState('on');
          s.addEventListener('release', () => setState('off'));
        })
        .catch(() => setState('off'));
    };
    acquire();
    // the lock is dropped when the page is hidden; re-acquire when visible again
    const onVis = () => {
      if (document.visibilityState === 'visible' && (!sentinel || sentinel.released)) acquire();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void sentinel?.release();
      setState('off');
    };
  }, [active, supported]);
  return supported ? state : 'unsupported';
}
