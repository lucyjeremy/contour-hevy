import { useEffect, useRef, useState } from "react";

/** The element's width, and the window height once known. */
export function useSize(initial: number) {
  const ref = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ width: initial, windowHeight: 900 });
  useEffect(() => {
    if (!ref.current) return;
    const observer = new ResizeObserver(([entry]) => setSize({ width: Math.round(entry.contentRect.width), windowHeight: innerHeight }));
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return [ref, size] as const;
}
