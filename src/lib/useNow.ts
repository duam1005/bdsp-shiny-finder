import { useEffect, useState } from 'react';
import { nowMs } from './time';

/** Re-render every animation frame (or every `everyMs`) with the current epoch ms. */
export function useNow(active = true, everyMs = 0): number {
  const [t, setT] = useState(nowMs());
  useEffect(() => {
    if (!active) return;
    let h = 0;
    let last = 0;
    const loop = () => {
      const n = nowMs();
      if (n - last >= everyMs) {
        last = n;
        setT(n);
      }
      h = requestAnimationFrame(loop);
    };
    h = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(h);
  }, [active, everyMs]);
  return t;
}
