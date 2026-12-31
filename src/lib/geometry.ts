import { bandLines, formLine, lastMove, recentSets, recordLine, type Holder, type RepRange } from "./frontier";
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
 * The whole frame has room for the first record at every rep count. The close frame starts just
 * under where the records stood a year ago, so a long history doesn't squeeze the last year into a
 * sliver. Both include every record shown on their dates.
 */
export function frames(lift: Lift, range: RepRange, end: number): { whole: Frame; close: Frame } {
  const lineAt = (day: number) =>
    recordLine(lift.sets, range.to, day).slice(range.from - 1).flatMap((h) => (h ? [h.kg] : []));
  const final = lineAt(end);
  const top = Math.max(...final, 1);
  const early = lift.sets[0].day + 30;
  const frame = (low: number): Frame => {
    const span = Math.max(top - low, top * 0.1, 5);
    return { lo: Math.max(0, low - span * 0.22), hi: top + span * 0.14 };
  };
  const close = Math.min(...lineAt(Math.max(early, end - 365)), ...final);
  const firsts: number[] = [];
  for (let reps = range.from; reps <= range.to; reps++) {
    const first = lift.sets.find((s) => s.reps >= reps);
    if (first) firsts.push(first.kg);
  }
  return { whole: frame(Math.min(close, ...firsts)), close: frame(close) };
}

const columns = (r: RepRange) => r.to - r.from + 1;

export const scaleX = (range: RepRange, box: Box) => (reps: number) =>
  box.left + ((reps - range.from + 0.5) / columns(range)) * box.width;

export const scaleY = (frame: Frame, box: Box) => (kg: number) =>
  box.top + box.height - ((Math.max(kg, frame.lo) - frame.lo) / (frame.hi - frame.lo)) * box.height;

const ease = (t: number) => 0.35 * t + 0.65 * t * t * (3 - 2 * t);

/** Height of a record line anywhere between two rep counts. */
function kgAt(line: Holder[], range: RepRange, reps: number): number {
  const at = (r: number) => line[Math.min(Math.max(r, range.from), range.to) - 1]?.kg ?? 0;
  const below = Math.floor(reps);
  return at(below) + (at(below + 1) - at(below)) * ease(reps - below);
}

/**
 * Points along a record line. The curve passes through the exact weight at every whole rep.
 * Between reps it is a weighted average of the two neighbours, so an older line can never
 * cross a newer one.
 */
function trace(line: Holder[], range: RepRange, frame: Frame, box: Box): [number, number, number][] {
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const points: [number, number, number][] = [];
  const add = (reps: number) => {
    const kg = kgAt(line, range, reps);
    points.push([x(reps), y(kg), kg]);
  };
  add(range.from - 0.5);
  const STEPS = 10;
  for (let reps = range.from; reps <= range.to; reps++) {
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      if (reps === range.to && t > 0.5) break;
      add(reps + t);
    }
  }
  return points;
}

const join = (points: number[][]) =>
  points.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");

const shown = (line: Holder[], range: RepRange) => line.slice(range.from - 1).some(Boolean);

export function areaPath(line: Holder[], range: RepRange, frame: Frame, box: Box): string {
  if (!shown(line, range)) return "";
  const bottom = (box.top + box.height).toFixed(1);
  return `${join(trace(line, range, frame, box))}L${(box.left + box.width).toFixed(1)} ${bottom}L${box.left.toFixed(1)} ${bottom}Z`;
}

/** The line stops at the longest set done rather than falling off a cliff, and wherever it leaves the frame. */
export function linePath(line: Holder[], range: RepRange, frame: Frame, box: Box): string {
  if (!shown(line, range)) return "";
  const last = line.findLastIndex(Boolean) + 1;
  const end = scaleX(range, box)(last === range.to ? last + 0.5 : last) + 0.01;
  const pieces: number[][][] = [[]];
  for (const point of trace(line, range, frame, box)) {
    if (point[0] <= end && point[2] >= frame.lo) pieces[pieces.length - 1].push(point);
    else if (pieces[pieces.length - 1].length) pieces.push([]);
  }
  return pieces.filter((p) => p.length > 1).map(join).join("");
}

/** Round weight ticks in the lifter's own unit, returned in kg. */
export function weightTicks(frame: Frame, unit: Unit, count: number): { kg: number; label: string }[] {
  const factor = unit === "kg" ? 1 : 2.2046226218;
  const lo = frame.lo * factor;
  const hi = frame.hi * factor;
  // Labels round to 0.25 kg or 0.5 lb, so no finer steps than they can show.
  const rough = Math.max((hi - lo) / count, 0.5);
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * base).find((s) => s >= rough) ?? base * 10;
  const ticks = [];
  for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) {
    ticks.push({ kg: v / factor, label: String(toUnit(v / factor, unit)) });
  }
  return ticks;
}

export type EdgeLabel = { text: string; x: number; y: number; dot: { x: number; y: number }; leader: boolean };

/**
 * At most two labels on the map: the record the lift opens on, and the last date the quiet stretch
 * moved. The edge only ever falls to the right, so a label that starts at its own rep count sits
 * clear of it. If there's no room it moves left, rises above the edge, and gets a line to its spot.
 */
export function edgeLabels(
  model: MapModel, frame: Frame, box: Box, focus: number | null, quiet: number[], charWidth: number,
  text: { record: (set: NonNullable<Holder>) => string; since: (day: number) => string },
): EdgeLabel[] {
  const { range, record } = model;
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const width = (label: string) => label.length * charWidth;
  const place = (reps: number, label: string): EdgeLabel => {
    const dot = { x: x(reps), y: y(record[reps - 1]!.kg) };
    const left = Math.max(box.left + 2, Math.min(dot.x - 3, box.left + box.width - width(label) - 2));
    // The line only falls, so its height at the label's left end is the highest thing underneath.
    const top = y(kgAt(record, range, range.from - 0.5 + ((left - box.left) / box.width) * columns(range)));
    const leader = dot.y - top > charWidth;
    return { text: label, x: left, y: Math.max(top - charWidth * 1.35, box.top + charWidth * 1.5), dot, leader };
  };

  const main = focus && record[focus - 1];
  if (!focus || !main) return [];
  const labels = [place(focus, text.record(main))];
  const at = lastMove(record, quiet);
  const old = at && record[at - 1];
  if (at && old && old !== main) {
    const second = place(at, text.since(old.day));
    const [l, r] = second.x < labels[0].x ? [second, labels[0]] : [labels[0], second];
    if (l.x + width(l.text) + charWidth < r.x || Math.abs(l.y - r.y) > charWidth * 2.6) labels.push(second);
  }
  return labels;
}
