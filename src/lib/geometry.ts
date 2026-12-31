import { bandLines, formLine, recentSets, recordLine, type Holder, type RepRange } from "./frontier";
import type { Lift, Unit } from "./types";
import { toUnit } from "./units";

export type Box = { left: number; top: number; width: number; height: number };

/** Weight axis in kg. `close` frames the last year; `whole` holds still while history plays. */
export type Frame = { lo: number; hi: number };

export type MapModel = {
  range: RepRange;
  bands: Holder[][];
  record: Holder[];
  form: Holder[];
  recent: number[];
};

export function mapModel(lift: Lift, range: RepRange, asOf: number): MapModel {
  return {
    range,
    bands: bandLines(lift.sets, range.to, asOf),
    record: recordLine(lift.sets, range.to, asOf),
    form: formLine(lift.sets, range.to, asOf),
    recent: recentSets(lift.sets, range.to, asOf),
  };
}

/**
 * The whole frame reaches down to the first month of training. The close frame starts just under
 * where the records stood a year ago, so a long history doesn't squeeze the last year into a sliver.
 * Both always include every record on show.
 */
export function frames(lift: Lift, range: RepRange, end: number): { whole: Frame; close: Frame } {
  const lineAt = (day: number) =>
    recordLine(lift.sets, range.to, day).slice(range.from - 1).flatMap((h) => (h ? [h.kg] : []));
  const final = lineAt(end);
  const top = Math.max(...final, 1);
  const early = lift.sets[0].day + 30;
  const frame = (day: number): Frame => {
    const low = Math.min(...lineAt(day), ...final);
    const hi = top + Math.max(top - low, top * 0.05) * 0.14;
    return { lo: Math.max(0, low - Math.max(hi - low, top * 0.1) * 0.22), hi };
  };
  return { whole: frame(early), close: frame(Math.max(early, end - 365)) };
}

const columns = (r: RepRange) => r.to - r.from + 1;

export const scaleX = (range: RepRange, box: Box) => (reps: number) =>
  box.left + ((reps - range.from + 0.5) / columns(range)) * box.width;

export const scaleY = (frame: Frame, box: Box) => (kg: number) =>
  box.top + box.height - ((Math.max(kg, frame.lo) - frame.lo) / (frame.hi - frame.lo)) * box.height;

/**
 * Points along a record line. The curve passes through the exact weight at every whole rep.
 * Between reps it is a weighted average of the two neighbours, so an older line can never
 * cross a newer one.
 */
function trace(line: Holder[], range: RepRange, frame: Frame, box: Box): [number, number][] {
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const at = (reps: number) => line[Math.min(reps, range.to) - 1]?.kg ?? 0;
  const points: [number, number][] = [[x(range.from - 0.5), y(at(range.from))]];
  const STEPS = 10;
  for (let reps = range.from; reps <= range.to; reps++) {
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      if (reps === range.to && t > 0.5) break;
      const ease = 0.35 * t + 0.65 * t * t * (3 - 2 * t);
      points.push([x(reps + t), y(at(reps) + (at(reps + 1) - at(reps)) * ease)]);
    }
  }
  return points;
}

const join = (points: [number, number][]) =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

const shown = (line: Holder[], range: RepRange) => line.slice(range.from - 1).some(Boolean);

export function areaPath(line: Holder[], range: RepRange, frame: Frame, box: Box): string {
  if (!shown(line, range)) return "";
  const bottom = (box.top + box.height).toFixed(1);
  return `${join(trace(line, range, frame, box))}L${(box.left + box.width).toFixed(1)} ${bottom}L${box.left.toFixed(1)} ${bottom}Z`;
}

/** The line stops at the longest set done, rather than falling off a cliff after it. */
export function linePath(line: Holder[], range: RepRange, frame: Frame, box: Box): string {
  if (!shown(line, range)) return "";
  const last = line.findLastIndex(Boolean) + 1;
  const end = scaleX(range, box)(last === range.to ? last + 0.5 : last) + 0.01;
  return join(trace(line, range, frame, box).filter(([x]) => x <= end));
}

/** Round weight ticks in the lifter's own unit, returned in kg. */
export function weightTicks(frame: Frame, unit: Unit, count: number): { kg: number; label: string }[] {
  const factor = unit === "kg" ? 1 : 2.2046226218;
  const lo = frame.lo * factor;
  const hi = frame.hi * factor;
  const rough = (hi - lo) / count;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * base).find((s) => s >= rough) ?? base * 10;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    ticks.push({ kg: v / factor, label: String(toUnit(v / factor, unit)) });
  }
  return ticks;
}

/** The rep count in a stretch whose record is newest, nearest the middle if several share it. */
export function lastMove(record: Holder[], stretch: number[]): number | null {
  const middle = (stretch[0] + stretch[stretch.length - 1]) / 2;
  const day = (r: number) => record[r - 1]?.day ?? -Infinity;
  return stretch.toSorted((a, b) => day(b) - day(a) || Math.abs(a - middle) - Math.abs(b - middle))[0] ?? null;
}

export type EdgeLabel = { text: string; x: number; y: number };

/**
 * At most two labels on the map: the newest record, and the last date the quiet stretch moved.
 * The second is dropped if it would run into the first.
 */
export function edgeLabels(
  model: MapModel, frame: Frame, box: Box, quiet: number[], charWidth: number,
  text: { newest: (set: NonNullable<Holder>) => string; since: (day: number) => string },
): EdgeLabel[] {
  const { range, record } = model;
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const place = (reps: number, label: string): EdgeLabel => {
    const half = (label.length * charWidth) / 2;
    const cx = Math.min(Math.max(x(reps), box.left + half + 4), box.left + box.width - half - 4);
    // Sit clear of the highest bit of edge underneath the text.
    let top = Infinity;
    for (let r = range.from; r <= range.to; r++) {
      const h = record[r - 1];
      if (h && Math.abs(x(r) - cx) < half + box.width / columns(range) / 2) top = Math.min(top, y(h.kg));
    }
    return { text: label, x: cx, y: Math.max(top - charWidth * 1.4, box.top + charWidth * 2) };
  };

  let newest: { set: NonNullable<Holder>; reps: number } | null = null;
  for (let r = range.from; r <= range.to; r++) {
    const h = record[r - 1];
    if (h && (!newest || h.day > newest.set.day || (h.day === newest.set.day && r <= h.reps))) newest = { set: h, reps: r };
  }
  if (!newest) return [];
  const labels = [place(newest.reps, text.newest(newest.set))];
  const at = lastMove(record, quiet);
  const old = at ? record[at - 1] : null;
  if (at && old && old !== newest.set) {
    const second = place(at, text.since(old.day));
    const gap = ((second.text.length + labels[0].text.length) * charWidth) / 2 + charWidth;
    if (Math.abs(second.x - labels[0].x) > gap || Math.abs(second.y - labels[0].y) > charWidth * 2.6) labels.push(second);
  }
  return labels;
}
