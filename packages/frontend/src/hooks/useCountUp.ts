import { useEffect, useState } from 'react';
import { animationsEnabled, COUNT_UP_MS } from './motion';

const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/** Animates from 0 to `target` once `active` turns true; returns the current value. */
export function useCountUp(target: number, active: boolean): number {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (!active) return;
    if (!animationsEnabled()) {
      setValue(target);
      return;
    }

    let frame = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min((now - start) / COUNT_UP_MS, 1);
      setValue(target * easeOutCubic(progress));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, active]);

  return value;
}
