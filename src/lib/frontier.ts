import type { Lift, SetRecord } from "./types";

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

/** How long ago a record was set. Index 0 is the newest band and gets the strongest colour. */
export const BANDS = [
  { days: 28, label: "Last 4 weeks" },
  { days: 91, label: "1 to 3 months" },
  { days: 182, label: "3 to 6 months" },
  { days: 365, label: "6 to 12 months" },
  { days: 730, label: "1 to 2 years" },
  { days: Infinity, label: "Over 2 years" },
] as const;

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

export const FORM_DAYS = 56;

/** Best of the last 8 weeks: what the lifter is showing now, next to what they have ever shown. */
export const formLine = (sets: SetRecord[], maxReps: number, asOf: number) =>
  frontier(sets, maxReps, asOf - FORM_DAYS, asOf);

/** Epley. Only used for suggestions, never for the map itself. */
export const oneRepMax = (kg: number, reps: number) => (reps === 1 ? kg : kg * (1 + reps / 30));
export const weightFor = (max: number, reps: number) => (reps === 1 ? max : max / (1 + reps / 30));

export type Reach = { reps: number; kg: number; record: number; estimate: number; from: SetRecord };

const DEFAULT_STEP = { kg: 2.5, lb: 5 / 2.2046226218 };
/** Share of the estimate actually suggested, because the formula runs high for untrained rep ranges. */
const MARGIN = 0.95;
const MAX_REP_GAP = 4;

/** The usual jump between weights this lifter has loaded, such as 1 kg on small dumbbells. */
function usualStep(used: number[], fallback: number): number {
  const counts = new Map<number, number>();
  for (let i = 1; i < used.length; i++) {
    const gap = Math.round((used[i] - used[i - 1]) * 100) / 100;
    if (gap >= 0.5 && gap <= 10) counts.set(gap, (counts.get(gap) ?? 0) + 1);
  }
  const [top] = [...counts].sort((a, b) => b[1] - a[1]);
  return top && top[1] >= 2 ? top[0] : fallback;
}

/**
 * Spots just outside the record line that a recent set suggests are already there.
 * Kept narrow on purpose: 3 to 12 reps, within 4 reps of a set done in the last 8 weeks,
 * 5% under the estimate, and on a weight this lifter's equipment allows.
 */
export function withinReach(lift: Lift, maxReps: number, asOf: number, unit: "kg" | "lb"): Reach[] {
  let source: SetRecord | null = null;
  let max = 0;
  for (const s of lift.sets) {
    if (s.day > asOf) break;
    if (s.day <= asOf - FORM_DAYS || s.reps > 12) continue;
    const m = oneRepMax(s.kg, s.reps);
    if (m > max) {
      max = m;
      source = s;
    }
  }
  // Epley works on total load. With added weight the bodyweight part is missing, so no estimate.
  if (!source || lift.addedWeight) return [];

  const used = [...new Set(lift.sets.filter((s) => s.day <= asOf).map((s) => s.kg))].sort((a, b) => a - b);
  const heaviest = used[used.length - 1];
  const step = usualStep(used, DEFAULT_STEP[unit]);
  const line = recordLine(lift.sets, maxReps, asOf);
  const out: Reach[] = [];
  for (let reps = 3; reps <= Math.min(12, maxReps); reps++) {
    if (reps === source.reps || Math.abs(reps - source.reps) > MAX_REP_GAP) continue;
    const record = line[reps - 1]?.kg ?? 0;
    const estimate = weightFor(max, reps);
    // Counts in whole steps up or down from the heaviest weight they have loaded.
    const kg = heaviest + Math.floor((estimate * MARGIN - heaviest) / step + 1e-6) * step;
    if (record > 0 && kg > record + 0.01) out.push({ reps, kg, record, estimate, from: source });
  }
  return out.sort((a, b) => b.kg / b.record - a.kg / a.record);
}

/** Rep axis length: covers nearly all of the lifter's sets, between 8 and 20. */
export function repAxis(sets: SetRecord[]): number {
  if (!sets.length) return 12;
  const reps = sets.map((s) => s.reps).sort((a, b) => a - b);
  const p97 = reps[Math.min(reps.length - 1, Math.floor(reps.length * 0.97))];
  return Math.max(8, Math.min(20, p97 + 1));
}
