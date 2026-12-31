import { bandLines, formLine, oneRepMax, recordLine, weightFor, withinReach, type Holder } from "./frontier";
import type { Lift, Unit } from "./types";
import { toUnit } from "./units";

export type Box = { left: number; top: number; width: number; height: number };

export type MapModel = {
  maxReps: number;
  /** Weight axis in kg. Fixed per lift, so the map grows inside a still frame as time moves. */
  lo: number;
  hi: number;
  bands: Holder[][];
  record: Holder[];
  form: Holder[];
  reach: ReturnType<typeof withinReach>;
};

export function mapModel(lift: Lift, maxReps: number, asOf: number, end: number, unit: Unit): MapModel {
  const finalLine = recordLine(lift.sets, maxReps, end);
  const firstDay = lift.sets[0]?.day ?? end;
  const early = recordLine(lift.sets, maxReps, firstDay + 30).flatMap((h) => (h ? [h.kg] : []));
  // Leaves room for the highest suggestion any date could produce, so nothing lands outside the frame.
  const strongest = lift.addedWeight ? 0 : Math.max(0, ...lift.sets.filter((s) => s.reps <= 12).map((s) => oneRepMax(s.kg, s.reps)));
  const hi = Math.max(finalLine[0]?.kg ?? 1, weightFor(strongest, 3) * 0.95) * 1.08;
  const lo = Math.min(Math.min(...early, hi) * 0.85, hi * 0.6);
  return {
    maxReps, lo, hi,
    bands: bandLines(lift.sets, maxReps, asOf),
    record: recordLine(lift.sets, maxReps, asOf),
    form: formLine(lift.sets, maxReps, asOf),
    reach: withinReach(lift, maxReps, asOf, unit).slice(0, 3),
  };
}

export const scaleX = (m: MapModel, box: Box) => (reps: number) =>
  box.left + ((reps - 0.5) / m.maxReps) * box.width;

export const scaleY = (m: MapModel, box: Box) => (kg: number) =>
  box.top + box.height - ((Math.max(kg, m.lo) - m.lo) / (m.hi - m.lo)) * box.height;

/**
 * Points along a record line. The curve passes through the exact weight at every whole rep.
 * Between reps it is a weighted average of the two neighbours, so an older line can never
 * cross a newer one.
 */
function trace(line: Holder[], m: MapModel, box: Box): [number, number][] {
  const x = scaleX(m, box);
  const y = scaleY(m, box);
  const at = (i: number) => line[Math.min(Math.max(i, 0), line.length - 1)]?.kg ?? 0;
  const points: [number, number][] = [[x(0.5), y(at(0))]];
  const STEPS = 10;
  for (let i = 0; i < line.length; i++) {
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      const ease = 0.35 * t + 0.65 * t * t * (3 - 2 * t);
      const reps = i + 1 + t;
      if (reps > line.length + 0.5) break;
      points.push([x(reps), y(at(i) + (at(i + 1) - at(i)) * ease)]);
    }
  }
  points.push([x(line.length + 0.5), y(at(line.length - 1))]);
  return points;
}

const join = (points: [number, number][]) =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

export function areaPath(line: Holder[], m: MapModel, box: Box): string {
  if (!line.some(Boolean)) return "";
  const bottom = (box.top + box.height).toFixed(1);
  return `${join(trace(line, m, box))}L${(box.left + box.width).toFixed(1)} ${bottom}L${box.left.toFixed(1)} ${bottom}Z`;
}

/** The line stops at the longest set done, rather than falling off a cliff after it. */
export function linePath(line: Holder[], m: MapModel, box: Box): string {
  const last = line.findLastIndex(Boolean) + 1;
  if (!last) return "";
  const end = scaleX(m, box)(last === line.length ? last + 0.5 : last) + 0.01;
  return join(trace(line, m, box).filter(([x]) => x <= end));
}

/** Round weight ticks in the lifter's own unit, returned in kg. */
export function weightTicks(m: MapModel, unit: Unit, count: number): { kg: number; label: string }[] {
  const factor = unit === "kg" ? 1 : 2.2046226218;
  const lo = m.lo * factor;
  const hi = m.hi * factor;
  const rough = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * base).find((s) => s >= rough) ?? base * 10;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    const kg = v / factor;
    ticks.push({ kg, label: String(toUnit(kg, unit)) });
  }
  return ticks;
}
