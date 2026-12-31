import { bandOf, formLine, milestones, recordLine, withinReach } from "./frontier";
import type { Lift, Unit } from "./types";
import { formatDay, weight } from "./units";

export type Note = { kind: "shape" | "form" | "reach"; title: string; body: string; reps?: number };

const HALF_YEAR = 182;

/** Short, checkable statements. Each one names the reps, weight and date it rests on. */
export function fieldNotes(lift: Lift, maxReps: number, asOf: number, unit: Unit): Note[] {
  const notes: Note[] = [];
  const now = recordLine(lift.sets, maxReps, asOf);
  const then = recordLine(lift.sets, maxReps, asOf - HALF_YEAR);

  // 1. Which side of the map moved, comparing a low rep count with a high one.
  const gain = (r: number) => {
    const a = now[r - 1]?.kg;
    const b = then[r - 1]?.kg;
    return a && b ? { reps: r, kg: a - b, share: (a - b) / b } : null;
  };
  const low = [3, 4, 5, 6].map(gain).filter((g) => g !== null);
  const high = [8, 10, 12].filter((r) => r <= maxReps).map(gain).filter((g) => g !== null);
  if (low.length && high.length) {
    let pair = { a: low[0], b: high[0] };
    for (const a of low)
      for (const b of high)
        if (Math.abs(a.share - b.share) > Math.abs(pair.a.share - pair.b.share)) pair = { a, b };
    const [fast, slow] = pair.a.share >= pair.b.share ? [pair.a, pair.b] : [pair.b, pair.a];
    if (fast.share - slow.share >= 0.03) {
      const last = milestones(lift.sets, slow.reps, asOf)[0].set;
      const slowText =
        slow.kg < 0.01
          ? `At ${slow.reps} reps it hasn't moved since ${formatDay(last.day)}.`
          : `At ${slow.reps} reps it rose ${weight(slow.kg, unit)}.`;
      notes.push({
        kind: "shape",
        reps: slow.reps,
        title: fast.reps < slow.reps ? "The heavy side is pulling ahead" : "The high-rep side is pulling ahead",
        body: `In the last 6 months your record at ${fast.reps} reps rose ${weight(fast.kg, unit)}. ${slowText}`,
      });
    } else if (fast.kg < 0.01) {
      const newest = Math.max(...now.map((h) => h?.day ?? -Infinity));
      notes.push({
        kind: "shape",
        title: "No side has moved in 6 months",
        body: `The newest record anywhere on this map is from ${formatDay(newest)}.`,
      });
    } else {
      notes.push({
        kind: "shape",
        title: "Growing evenly",
        body: `In the last 6 months your record rose ${weight(pair.a.kg, unit)} at ${pair.a.reps} reps and ${weight(pair.b.kg, unit)} at ${pair.b.reps} reps.`,
      });
    }
  }

  // 2. Recent best against all-time best, at the rep count where the gap is widest.
  const form = formLine(lift.sets, maxReps, asOf);
  let gap: { reps: number; now: number; record: number; day: number } | null = null;
  for (let r = 3; r <= Math.min(12, maxReps); r++) {
    const f = form[r - 1];
    const h = now[r - 1];
    if (!f || !h || f.kg >= h.kg) continue;
    if (!gap || f.kg / h.kg < gap.now / gap.record) gap = { reps: r, now: f.kg, record: h.kg, day: h.day };
  }
  if (!form.some(Boolean)) {
    const last = lift.sets.filter((s) => s.day <= asOf).at(-1);
    if (last)
      notes.push({
        kind: "form",
        title: "Not trained in the last 8 weeks",
        body: `Your last working set here was on ${formatDay(last.day)}.`,
      });
  } else if (gap && gap.now / gap.record < 0.95 && bandOf(gap.day, asOf) > 0) {
    notes.push({
      kind: "form",
      reps: gap.reps,
      title: `Below your best at ${gap.reps} reps`,
      body: `Your best in the last 8 weeks is ${weight(gap.now, unit)}. The record is ${weight(gap.record, unit)}, from ${formatDay(gap.day)}. You may simply not have tried it lately.`,
    });
  }

  // 3. The nearest open ground.
  const reach = withinReach(lift, maxReps, asOf, unit)[0];
  if (reach) {
    notes.push({
      kind: "reach",
      reps: reach.reps,
      title: `Try ${weight(reach.kg, unit)} for ${reach.reps}`,
      body: `Your ${weight(reach.from.kg, unit)} × ${reach.from.reps} on ${formatDay(reach.from.day)} suggests about ${weight(reach.estimate, unit)} for ${reach.reps}, and your record there is ${weight(reach.record, unit)}. The suggestion sits 5% under that estimate (Epley formula) and assumes a fresh set.`,
    });
  }
  return notes;
}
