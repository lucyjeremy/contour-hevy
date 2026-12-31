import { FORM_DAYS, lastMove, NEW_DAYS, recentSets, recordLine, type RepRange } from "./frontier";
import type { Lift, Unit } from "./types";
import { formatDay, formatMonth, toUnit } from "./units";

export type State = "across" | "partly" | "started" | "quiet" | "resting" | "none";

/** Where on this lift's own range the new records are. */
export type Side = "all" | "heavy" | "middle" | "high" | null;

export type Finding = {
  state: State;
  side: Side;
  /** The rep count to open on: the biggest gain among the new ones, or the last one to move. */
  focus: number | null;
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
  const none = { detail: null, fresh: [], quiet: [], side: null, focus: null };
  if (!first || first.day > asOf) {
    const text = first ? `First trained ${formatDay(first.day)}` : "No sets yet";
    return { ...none, state: "none", headline: [text], short: "Not started yet" };
  }

  const line = recordLine(lift.sets, to, asOf);
  const columns = Array.from({ length: to - from + 1 }, (_, i) => from + i).filter((r) => line[r - 1]);
  const day = (r: number) => line[r - 1]!.day;
  const near = (d: number) => formatDay(d, new Date(d * 864e5).getUTCFullYear() !== new Date(asOf * 864e5).getUTCFullYear());

  // A rare set outside the drawn range can still be a record, so the sentence must not deny it.
  const longestSet = Math.max(...lift.sets.map((s) => s.reps));
  const elsewhere = recordLine(lift.sets, longestSet, asOf).some(
    (h, i) => h && (i + 1 < from || i + 1 > to) && asOf - h.day < NEW_DAYS,
  );

  const fresh = columns.filter((r) => asOf - day(r) < NEW_DAYS);
  const quietRuns = runs(columns.filter((r) => asOf - day(r) >= NEW_DAYS)).sort((a, b) => b.length - a.length);
  const quiet = quietRuns[0] ?? [];
  const recent = recentSets(lift.sets, to, asOf);
  const weighted = lift.addedWeight ? "weighted sets" : "sets";

  const freshRuns = runs(fresh);
  let detail: string | null = null;
  let focus = lastMove(line, fresh.length ? fresh : columns);
  if (first.day <= asOf - HALF_YEAR) {
    const then = recordLine(lift.sets, to, asOf - HALF_YEAR);
    let top: { reps: number; from: number; to: number } | null = null;
    for (const r of fresh.length ? fresh : columns) {
      const before = then[r - 1]?.kg;
      const now = line[r - 1]!.kg;
      if (before && now > before && (!top || now / before > top.to / top.from)) top = { reps: r, from: before, to: now };
    }
    if (top) {
      if (fresh.length) focus = top.reps;
      detail = `Biggest change in 6 months: ${toUnit(top.from, unit)} to ${toUnit(top.to, unit)} ${unit} at ${top.reps} ${top.reps === 1 ? "rep" : "reps"}.`;
    }
  }

  const longest = freshRuns.toSorted((a, b) => b.length - a.length)[0];
  const side: Side = !longest
    ? null
    : fresh.length >= columns.length * 0.8
      ? "all"
      : longest[0] === columns[0]
        ? "heavy"
        : longest[longest.length - 1] === columns[columns.length - 1]
          ? "high"
          : "middle";
  const common = { fresh, side, focus };

  if (asOf - first.day < NEW_DAYS)
    return {
      ...common, state: "started", detail: null, quiet,
      headline: ["Everything here is new.", `You started on ${near(first.day)}.`],
      short: "Just started",
    };

  if (!fresh.length && recent.every((n) => n === 0)) {
    const last = lift.sets.filter((s) => s.day <= asOf).at(-1)!;
    return {
      ...common, state: "resting", detail: `The last one was on ${formatDay(last.day)}.`, quiet,
      headline: [`No ${weighted} in the last 8 weeks.`],
      short: "Not trained lately",
    };
  }

  if (!quiet.length)
    return {
      ...common, state: "across", detail, quiet,
      headline: ["New records at every rep count you train."],
      short: "New at every rep count",
    };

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
  const skipped = (run: number[]) => {
    const { start, end } = edge(run);
    const which = start ? `under ${run[run.length - 1] + 1}` : end ? `over ${run[0] - 1}` : `of ${span(run)}`;
    return `No ${weighted} ${which} reps in the last 8 weeks.`;
  };

  if (!fresh.length) {
    const newest = Math.max(...columns.map(day));
    return {
      ...common, state: "quiet", detail, quiet,
      headline: [
        `No new record ${elsewhere ? `at ${span(columns)} reps ` : ""}since ${near(newest)}.`,
        ...(untouched && untouched.length < columns.length ? [skipped(untouched)] : []),
      ],
      short: `Nothing new since ${formatMonth(newest)}`,
    };
  }

  const where =
    freshRuns.length <= 2
      ? `${freshRuns.map(span).join(" and ")} ${fresh.length === 1 && fresh[0] === 1 ? "rep" : "reps"}`
      : `${fresh.length} of ${columns.length} rep counts`;

  const headline = `New ${fresh.length === 1 ? "record" : "records"} at ${where}.`;
  // A gap of one rep count is chance more often than news, so it gets no sentence of its own.
  if (quiet.length === 1) {
    const [gap] = quiet;
    const inside = columns.length - fresh.length === 1 && gap !== columns[0] && gap !== columns[columns.length - 1];
    return {
      ...common, state: "partly", detail, quiet,
      headline: [inside ? `New records at ${span(columns)} reps, except ${gap}.` : headline],
      short: `New at ${where}`,
    };
  }

  let rest = `Nothing new at ${span(quiet)} reps since ${near(Math.max(...quiet.map(day)))}.`;
  if (untouched) rest = skipped(untouched);

  return {
    ...common, state: "partly", detail, quiet: untouched ?? quiet,
    headline: [headline, rest],
    short: `New at ${where}`,
  };
}

/**
 * For the opening animation: an earlier date on which this lift was growing somewhere else
 * entirely. Null when the story never moved.
 */
export function earlierChapter(lift: Lift, range: RepRange, end: number, unit: Unit): number | null {
  const today = new Set(findingFor(lift, range, end, unit).fresh);
  let best: { day: number; count: number } | null = null;
  for (let day = end - NEW_DAYS; day > lift.sets[0].day + NEW_DAYS; day -= 7) {
    const then = findingFor(lift, range, day, unit);
    if (then.state !== "partly" || then.fresh.some((r) => today.has(r))) continue;
    if (!best || then.fresh.length > best.count) best = { day, count: then.fresh.length };
  }
  return best && best.day;
}

/** Counts every lift with a new record by where on its own range the record is. */
export function overview(findings: Finding[]): string {
  const moving = findings.filter((f) => f.side);
  const count = (side: Side) => moving.filter((f) => f.side === side).length;
  const parts = [
    [count("heavy"), "at the heavy end"],
    [count("middle"), "in the middle"],
    [count("high"), "at the high-rep end"],
    [count("all"), "nearly everywhere"],
  ].filter(([n]) => n);
  const lifts = `${findings.length} ${findings.length === 1 ? "lift" : "lifts"}`;
  if (!parts.length) return `None of your ${lifts} has a new record in the last 3 months.`;
  return `${moving.length} of your ${lifts} ${moving.length === 1 ? "has" : "have"} a new record: ${parts.map(([n, where]) => `${n} ${where}`).join(", ")}.`;
}
