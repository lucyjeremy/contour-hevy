import { useEffect, useState } from "react";

/** Glides to a new target. A new key (another lift, say) jumps straight there. */
export function useEased(target: number, key: string): number {
  const [shown, setShown] = useState({ key, value: target });
  const value = shown.key === key ? shown.value : target;
  useEffect(() => {
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = value;
    const began = performance.now();
    let frame = requestAnimationFrame(function tick(now) {
      const t = still || from === target ? 1 : Math.min(1, Math.max(0, now - began) / 450);
      setShown({ key, value: from + (target - from) * (1 - (1 - t) ** 3) });
      if (t < 1) frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // Only a new target or key starts a glide; `value` changes on every step of one.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target, key]);
  return value;
}
