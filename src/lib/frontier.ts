import type { SetRecord } from "./types";

/**
 * The record line ("frontier") is plain bookkeeping, not a model.
 * At r reps it is the heaviest weight ever lifted for r reps or more.
 */
export type Holder = SetRecord | null;

/** Index 0 is one rep. Each entry is the set that holds the record at that rep count. */
export function frontier(sets: SetRecord[], maxReps: number, from: number, to: number): Holder[] {
  const best: Holder[] = new Array(maxReps).fill(null);
  for (const s of sets) {
    if (s.day > to) break;
    if (s.day <= from) continue;
    const i = Math.min(s.reps, maxReps) - 1;
    const held = best[i];
    // Sets arrive oldest first, so a tie stays with whoever got there first.
    if (!held || s.kg > held.kg) best[i] = s;
  }
  for (let i = maxReps - 2; i >= 0; i--) {
    const above = best[i + 1];
    const here = best[i];
    if (above && (!here || above.kg > here.kg || (above.kg === here.kg && above.day < here.day))) {
      best[i] = above;
    }
  }
  return best;
}

export const recordLine = (sets: SetRecord[], maxReps: number, asOf: number) =>
  frontier(sets, maxReps, -Infinity, asOf);

/** How long ago a record was set, newest first. The first two bands are "new" and drawn in orange. */
export const BANDS = [
  { days: 28, label: "4 wk" },
  { days: 91, label: "3 mo" },
  { days: 182, label: "6 mo" },
  { days: 365, label: "1 yr" },
  { days: 730, label: "2 yr" },
  { days: Infinity, label: "older" },
] as const;

export const NEW_DAYS = BANDS[1].days;
export const FORM_DAYS = 56;

export function bandOf(day: number, asOf: number): number {
  const age = asOf - day;
  return BANDS.findIndex((b) => age < b.days);
}

/** The record line as it stood at the start of each band, newest first. */
export function bandLines(sets: SetRecord[], maxReps: number, asOf: number): Holder[][] {
  return BANDS.map((_, i) =>
    recordLine(sets, maxReps, i === 0 ? asOf : asOf - BANDS[i - 1].days),
  );
}

export type Milestone = { set: SetRecord; gain: number };

/** Every time the record at `reps` went up, newest first. */
export function milestones(sets: SetRecord[], reps: number, asOf: number): Milestone[] {
  const out: Milestone[] = [];
  let best = 0;
  // Several sets on one day count as one step, the heaviest.
  for (const s of sets) {
    if (s.day > asOf) break;
    if (s.reps < reps || s.kg <= best) continue;
    const last = out[out.length - 1];
    if (last && last.set.day === s.day) {
      last.gain += s.kg - best;
      last.set = s;
    } else {
      out.push({ set: s, gain: s.kg - best });
    }
    best = s.kg;
  }
  return out.reverse();
}

/** Best of the last 8 weeks: what the lifter is showing now, next to what they have ever shown. */
export const formLine = (sets: SetRecord[], maxReps: number, asOf: number) =>
  frontier(sets, maxReps, asOf - FORM_DAYS, asOf);

export type RepRange = {
  from: number;
  to: number;
  /** Some sets went past `to`, so the last column means "or more". */
  open: boolean;
};

const MIN_COLUMNS = 5;
const MAX_COLUMNS = 20;

/**
 * The rep counts worth drawing: the shortest to the longest set that is part of this lifter's
 * training, meaning 3 workouts in their last year on the lift, or 2% of all of them. A stray
 * all-out set of 25 would otherwise stretch the map and end it in a false cliff. The heaviest
 * set ever always has its place, even a one-off single.
 */
export function repRange(sets: SetRecord[]): RepRange {
  const lastYear = (sets[sets.length - 1]?.day ?? 0) - 365;
  const total = new Set(sets.map((s) => s.workoutId)).size;
  const count = (reps: number, since: number) =>
    new Set(sets.filter((s) => s.reps === reps && s.day > since).map((s) => s.workoutId)).size;
  const all = [...new Set(sets.map((s) => s.reps))].sort((a, b) => a - b);
  const usual = all.filter((r) => count(r, lastYear) >= 3 || count(r, -Infinity) >= Math.max(3, total * 0.02));
  const reps = usual.length ? usual : all;
  let from = reps[0] ?? 1;
  let to = reps.findLast((r) => r < from + MAX_COLUMNS) ?? MIN_COLUMNS;
  const heaviest = sets.reduce<SetRecord | null>((top, s) => (!top || s.kg > top.kg ? s : top), null);
  from = Math.min(from, heaviest?.reps ?? from);
  // Someone who only does fives still gets a map, not a single bar.
  from = Math.max(1, Math.min(from, to - MIN_COLUMNS + 1));
  to = Math.max(to, from + MIN_COLUMNS - 1);
  return { from, to, open: (all[all.length - 1] ?? 0) > to };
}

/** Working sets at each rep count in the last 8 weeks. Index 0 is one rep; longer sets join the last column. */
export function recentSets(sets: SetRecord[], maxReps: number, asOf: number): number[] {
  const counts: number[] = new Array(maxReps).fill(0);
  for (const s of sets) {
    if (s.day > asOf) break;
    if (s.day > asOf - FORM_DAYS) counts[Math.min(s.reps, maxReps) - 1]++;
  }
  return counts;
}

/** The rep count in a stretch whose record is newest, nearest the middle if several share it. */
export function lastMove(record: Holder[], stretch: number[]): number | null {
  if (!stretch.length) return null;
  const middle = (stretch[0] + stretch[stretch.length - 1]) / 2;
  const day = (r: number) => record[r - 1]?.day ?? -Infinity;
  return stretch.toSorted((a, b) => day(b) - day(a) || Math.abs(a - middle) - Math.abs(b - middle))[0];
}
