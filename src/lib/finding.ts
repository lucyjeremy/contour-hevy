import { FORM_DAYS, NEW_DAYS, recentSets, recordLine, type RepRange } from "./frontier";
import type { Lift, Unit } from "./types";
import { formatDay, formatMonth, toUnit } from "./units";

export type State = "across" | "partly" | "started" | "quiet" | "resting" | "none";

export type Finding = {
  state: State;
  /** One or two sentences. */
  headline: string[];
  detail: string | null;
  /** A few words for the overview. */
  short: string;
  /** Rep counts whose record is under 3 months old, which are exactly the orange ones on the map. */
  fresh: number[];
  /** The widest stretch without one, or the part of it that has not been trained lately. */
  quiet: number[];
};

const HALF_YEAR = 182;

/** Splits rising numbers into unbroken runs: 3,4,5,9 gives [3,4,5],[9]. */
function runs(reps: number[]): number[][] {
  const out: number[][] = [];
  for (const r of reps) {
    const last = out[out.length - 1];
    if (last && last[last.length - 1] === r - 1) last.push(r);
    else out.push([r]);
  }
  return out;
}

const span = (run: number[]) => (run.length === 1 ? `${run[0]}` : `${run[0]}–${run[run.length - 1]}`);

/**
 * One sentence about a lift. It is read off the same record line the map draws, one rep count at a
 * time, so it cannot say anything the colours don't show.
 */
export function findingFor(lift: Lift, range: RepRange, asOf: number, unit: Unit): Finding {
  const { from, to } = range;
  const first = lift.sets[0];
  const none = { detail: null, fresh: [], quiet: [] };
  if (!first || first.day > asOf) {
    const text = first ? `First trained ${formatDay(first.day)}` : "No sets yet";
    return { ...none, state: "none", headline: [text], short: "Not started yet" };
  }

  const line = recordLine(lift.sets, to, asOf);
  const columns = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((r) => line[r - 1]);
  const day = (r: number) => line[r - 1]!.day;
  const near = (d: number) => formatDay(d, new Date(d * 864e5).getUTCFullYear() !== new Date(asOf * 864e5).getUTCFullYear());

  const fresh = columns.filter((r) => asOf - day(r) < NEW_DAYS);
  const quietRuns = runs(columns.filter((r) => asOf - day(r) >= NEW_DAYS)).sort((a, b) => b.length - a.length);
  const quiet = quietRuns[0] ?? [];
  const recent = recentSets(lift.sets, to, asOf);
  const weighted = lift.addedWeight ? "weighted sets" : "sets";

  let detail: string | null = null;
  if (first.day <= asOf - HALF_YEAR) {
    const then = recordLine(lift.sets, to, asOf - HALF_YEAR);
    let top: { reps: number; from: number; to: number } | null = null;
    for (const r of columns) {
      const before = then[r - 1]?.kg;
      const now = line[r - 1]!.kg;
      if (before && now > before && (!top || now / before > top.to / top.from)) top = { reps: r, from: before, to: now };
    }
    if (top)
      detail = `Biggest change in 6 months: ${toUnit(top.from, unit)} to ${toUnit(top.to, unit)} ${unit} at ${top.reps} ${top.reps === 1 ? "rep" : "reps"}.`;
  }

  if (asOf - first.day < NEW_DAYS)
    return {
      state: "started", detail: null, fresh, quiet,
      headline: ["Everything here is new.", `You started on ${near(first.day)}.`],
      short: "Just started",
    };

  if (!fresh.length && recent.every((n) => n === 0)) {
    const last = lift.sets.filter((s) => s.day <= asOf).at(-1)!;
    return {
      state: "resting", detail: `The last one was on ${formatDay(last.day)}.`, fresh, quiet,
      headline: [`No ${weighted} in the last 8 weeks.`],
      short: "Not trained lately",
    };
  }

  if (!quiet.length)
    return {
      state: "across", detail, fresh, quiet,
      headline: ["New records at every rep count you train."],
      short: "New at every rep count",
    };

  if (!fresh.length) {
    const newest = Math.max(...columns.map(day));
    return {
      state: "quiet", detail, fresh, quiet,
      headline: [`No new record since ${near(newest)}.`],
      short: `Nothing new since ${formatMonth(newest)}`,
    };
  }

  const freshRuns = runs(fresh);
  const where =
    freshRuns.length <= 2
      ? `${freshRuns.map(span).join(" and ")} ${fresh.length === 1 && fresh[0] === 1 ? "rep" : "reps"}`
      : `${fresh.length} of ${columns.length} rep counts`;

  // Not getting stronger and not going there are different things, so say which one it is.
  const edge = (run: number[]) => {
    const start = run[0] === columns[0];
    const end = run[run.length - 1] === columns[columns.length - 1];
    return { start, end, first: start ? 1 : run[0], last: end ? Infinity : run[run.length - 1] };
  };
  const within = (run: number[], days: number) => {
    const { first: lo, last: hi } = edge(run);
    return lift.sets.filter((s) => s.day <= asOf && s.day > asOf - days && s.reps >= lo && s.reps <= hi).length;
  };
  const untouched = runs(quiet.filter((r) => recent[r - 1] === 0))
    .filter((run) => run.length * 2 >= quiet.length && within(run, FORM_DAYS) === 0 && within(run, Infinity) >= 3)
    .sort((a, b) => b.length - a.length)[0];
  let rest = `Nothing new at ${span(quiet)} ${quiet.length === 1 && quiet[0] === 1 ? "rep" : "reps"} since ${near(Math.max(...quiet.map(day)))}.`;
  if (untouched) {
    const { start, end } = edge(untouched);
    const [a, b] = [untouched[0], untouched[untouched.length - 1]];
    const which = start ? `under ${b + 1}` : end ? `over ${a - 1}` : `of ${span(untouched)}`;
    rest = `No ${weighted} ${which} reps in the last 8 weeks.`;
  }

  return {
    state: "partly", detail, fresh, quiet: untouched ?? quiet,
    headline: [`New ${fresh.length === 1 ? "record" : "records"} at ${where}.`, rest],
    short: `New at ${where}`,
  };
}
