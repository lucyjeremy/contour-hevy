import { useEffect, useRef, useState } from "react";

/** The element's width, the window height, and how far the browser's text size is from the usual 16px. */
export function useSize(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: initial, windowHeight: 900, text: 1 });
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.round(entry.contentRect.width), windowHeight: innerHeight,
        text: parseFloat(getComputedStyle(document.documentElement).fontSize) / 16,
      }));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
