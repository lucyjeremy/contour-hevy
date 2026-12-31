import { describe, expect, it } from "vitest";
import { findingFor } from "./finding";
import { bandLines, bandOf, formLine, milestones, recordLine, repRange } from "./frontier";
import { edgeLabels, frames, mapModel } from "./geometry";
import { buildLibrary } from "./lifts";
import { splitSuspects } from "./quality";
import { SAMPLE_END, sampleData } from "./sample";
import type { Lift, SetRecord } from "./types";
import { formatDay, guessUnit, toUnit, weight } from "./units";

let n = 0;
const set = (day: number, kg: number, reps: number, workoutId = `w${day}`): SetRecord => ({ id: `s${n++}`, workoutId, day, kg, reps });
const lift = (sets: SetRecord[], extra: Partial<Lift> = {}): Lift => ({ id: "x", title: "X", addedWeight: false, sets, ...extra });

describe("record line", () => {
  const sets = [set(1, 60, 10), set(5, 80, 5), set(9, 80, 3), set(12, 70, 8)];
  it("credits a set to every lower rep count", () => {
    expect(recordLine(sets, 10, 20).map((h) => h?.kg)).toEqual([80, 80, 80, 80, 80, 70, 70, 70, 60, 60]);
  });
  it("keeps the first date when a record is only matched", () => {
    expect(recordLine(sets, 10, 20)[2]?.day).toBe(5);
  });
  it("ignores sets after the chosen date", () => {
    expect(recordLine(sets, 10, 4).map((h) => h?.kg)).toEqual(new Array(10).fill(60));
  });
  it("is empty past the most reps done, and folds longer sets into the last column", () => {
    expect(recordLine([set(1, 50, 6)], 8, 9)[6]).toBeNull();
    expect(recordLine([set(1, 50, 30)], 8, 9)[7]?.kg).toBe(50);
  });
  it("limits current form to the last 8 weeks", () => {
    expect(formLine([set(1, 100, 5), set(100, 80, 5)], 8, 110)[4]?.kg).toBe(80);
  });
});

describe("bands", () => {
  it("never lets an older line sit above a newer one", () => {
    const { workouts, templates } = sampleData();
    for (const l of buildLibrary(workouts, templates).lifts) {
      for (let asOf = SAMPLE_END - 500; asOf <= SAMPLE_END; asOf += 50) {
        const lines = bandLines(l.sets, 15, asOf);
        for (let k = 1; k < lines.length; k++)
          lines[k].forEach((h, r) => expect(h?.kg ?? 0).toBeLessThanOrEqual(lines[k - 1][r]?.kg ?? 0));
      }
    }
  });
  it("puts a record in the band matching its age", () => {
    expect([100, 73, 72, 9, -600].map((d) => bandOf(d, 100))).toEqual([0, 0, 1, 2, 4]);
  });
});

describe("milestones", () => {
  it("lists each step once, newest first, merging sets from one day", () => {
    const m = milestones([set(1, 60, 5), set(1, 65, 5), set(4, 65, 5), set(8, 70, 6)], 5, 9);
    expect(m.map((x) => [x.set.day, x.set.kg, x.gain])).toEqual([[8, 70, 5], [1, 65, 65]]);
  });
});

describe("rep range", () => {
  const thrice = (reps: number) => [1, 4, 8].map((d) => set(d, 50, reps));
  it("ignores a stray long set but keeps it in the last column", () => {
    expect(repRange([...thrice(5), ...thrice(8), ...thrice(10), set(9, 20, 30)])).toEqual({ from: 5, to: 10, open: true });
  });
  it("gives a one-rep-count lifter a map with room", () => {
    expect(repRange(thrice(5))).toEqual({ from: 1, to: 5, open: false });
    expect(repRange(thrice(1))).toEqual({ from: 1, to: 5, open: false });
    expect(repRange(thrice(25))).toEqual({ from: 21, to: 25, open: false });
  });
  it("drops rare long sets from a long history, but keeps a new block", () => {
    const years = Array.from({ length: 300 }, (_, i) => set(i * 5, 80, 5));
    const rare = [100, 500, 900, 1300].map((d) => set(d, 30, 25));
    const block = [1480, 1485, 1490].map((d) => set(d, 60, 12));
    const order = (a: SetRecord, b: SetRecord) => a.day - b.day;
    expect(repRange([...years, ...rare].sort(order)).to).toBe(5);
    expect(repRange([...years, ...rare, ...block].sort(order))).toEqual({ from: 5, to: 12, open: true });
  });
  it("ends on a rep count that was trained when the range is too wide to draw", () => {
    expect(repRange([...thrice(3), ...thrice(15), ...thrice(30)])).toEqual({ from: 3, to: 15, open: true });
  });
  it("falls back to whatever there is", () => expect(repRange([set(1, 50, 8)])).toEqual({ from: 4, to: 8, open: false }));
});

/** A lifter with their own habits: changing rep ranges, breaks, plateaus, odd long sets. */
function randomLift(seed: number): Lift {
  let state = seed * 7919 + 1;
  const rand = () => ((state = (state * 48271) % 2147483647) / 2147483647);
  const sets: SetRecord[] = [];
  let day = 0;
  let max = 40 + rand() * 120;
  let target = 3 + Math.floor(rand() * 10);
  const visits = 10 + Math.floor(rand() * 200);
  for (let i = 0; i < visits; i++) {
    day += 2 + Math.floor(rand() * 7) + (rand() < 0.03 ? 90 : 0);
    if (rand() < 0.06) target = 1 + Math.floor(rand() * 14);
    max *= rand() < 0.4 ? 1.004 : 1;
    const reps = rand() < 0.02 ? 25 : Math.max(1, target + Math.floor(rand() * 3) - 1);
    const kg = Math.max(2.5, Math.floor((max * (0.93 + rand() * 0.07)) / (1 + reps / 30) / 2.5) * 2.5);
    for (let k = 0; k < 3; k++) sets.push(set(day, kg, reps, `r${seed}-${i}`));
  }
  return lift(sets);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

describe("finding", () => {
  // Reads the sentence back and checks it against the raw sets, without the code that wrote it.
  const check = (l: Lift, asOf: number) => {
    const range = repRange(l.sets);
    const f = findingFor(l, range, asOf, "kg");
    const best = (r: number, day: number) => Math.max(0, ...l.sets.filter((s) => s.day <= day && s.reps >= r).map((s) => s.kg));
    const isNew = (r: number) => best(r, asOf) > best(r, asOf - 91);
    const columns = Array.from({ length: range.to - range.from + 1 }, (_, i) => range.from + i).filter((r) => best(r, asOf) > 0);
    const recent = (from: number, to: number) => l.sets.filter((s) => s.day <= asOf && s.day > asOf - 56 && s.reps >= from && s.reps <= to).length;
    const headline = f.headline.join(" ");
    const why = `${headline} (day ${asOf}, columns ${columns})`;

    expect(f.fresh, why).toEqual(columns.filter(isNew));
    const bands = bandLines(l.sets, range.to, asOf);
    for (const r of columns) expect((bands[0][r - 1]?.kg ?? 0) > (bands[2][r - 1]?.kg ?? 0), why).toBe(f.fresh.includes(r));

    const at = headline.match(/^New records? at ([\d– and]+) reps?\./);
    if (at) {
      const said = at[1].split(" and ").flatMap((part) => {
        const [a, b = a] = part.split("–").map(Number);
        return Array.from({ length: b - a + 1 }, (_, i) => a + i);
      });
      expect(said, why).toEqual(columns.filter(isNew));
    }
    const nothing = headline.match(/Nothing new at (\d+)(?:–(\d+))? reps? since (\d+) (\w+)(?: (\d+))?\./);
    if (nothing) {
      const [a, b] = [Number(nothing[1]), Number(nothing[2] ?? nothing[1])];
      const since = Date.UTC(Number(nothing[5] ?? new Date(asOf * 864e5).getUTCFullYear()), MONTHS.indexOf(nothing[4]), Number(nothing[3])) / 864e5;
      for (let r = a; r <= b; r++) expect(best(r, asOf), why).toBe(best(r, since));
    }
    const under = headline.match(/No sets under (\d+) reps in/);
    if (under) expect(recent(1, Number(under[1]) - 1), why).toBe(0);
    const over = headline.match(/No sets over (\d+) reps in/);
    if (over) expect(recent(Number(over[1]) + 1, 99), why).toBe(0);
    const of = headline.match(/No sets of (\d+)(?:–(\d+))? reps in/);
    if (of) expect(recent(Number(of[1]), Number(of[2] ?? of[1])), why).toBe(0);
    if (/^No sets in/.test(headline)) expect(recent(1, 99), why).toBe(0);
    if (/^New records at every/.test(headline)) expect(columns.every(isNew), why).toBe(true);
    if (/^No new record since/.test(headline)) expect(columns.some(isNew), why).toBe(false);
    const change = f.detail?.match(/: ([\d.]+) to ([\d.]+) kg at (\d+) rep/);
    if (change) {
      expect(best(Number(change[3]), asOf - 182), why).toBe(Number(change[1]));
      expect(best(Number(change[3]), asOf), why).toBe(Number(change[2]));
    }
    expect(headline).not.toMatch(/undefined|NaN|Infinity/);
    return f;
  };

  it("never says anything the sets don't show", () => {
    const states = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const l = randomLift(seed);
      const last = l.sets[l.sets.length - 1].day;
      for (const asOf of [l.sets[0].day, l.sets[0].day + 95, Math.floor(last / 2), last, last + 40, last + 120])
        if (asOf >= l.sets[0].day) states.add(check(l, asOf).state);
    }
    expect([...states].sort()).toEqual(["across", "partly", "quiet", "resting", "started"]);
  });

  it("tells not trained apart from stuck in the sample", () => {
    const { workouts, templates } = sampleData();
    const { lifts } = buildLibrary(workouts, templates);
    const say = (id: string) => check(lifts.find((l) => l.id === id)!, SAMPLE_END).headline.join(" ");
    expect(say("S-SQUAT")).toMatch(/^New records at .* No sets under \d reps in the last 8 weeks\.$/);
    expect(say("S-BENCH")).toMatch(/^New records at .* No sets over \d reps in the last 8 weeks\.$/);
    expect(say("S-ROW")).toMatch(/^No new record since/);
  });
  it("speaks of weighted sets when bodyweight sets are left out", () => {
    const l = lift([set(1, 10, 5), set(50, 12.5, 5), set(100, 15, 5)], { addedWeight: true });
    expect(findingFor(l, repRange(l.sets), 260, "kg").headline).toEqual(["No weighted sets in the last 8 weeks."]);
  });
});

describe("frame", () => {
  it("shows every record and keeps labels inside", () => {
    const box = { left: 42, top: 8, width: 290, height: 240 };
    for (let seed = 1; seed <= 120; seed++) {
      const l = randomLift(seed);
      const range = repRange(l.sets);
      const end = l.sets[l.sets.length - 1].day;
      const both = frames(l, range, end);
      const model = mapModel(l, range, end);
      for (const frame of [both.whole, both.close]) {
        for (const h of model.record.slice(range.from - 1)) if (h) expect(h.kg).toBeGreaterThan(frame.lo);
        expect(frame.hi).toBeGreaterThan(model.record[range.from - 1]!.kg);
        const quiet = findingFor(l, range, end, "kg").quiet;
        const labels = edgeLabels(model, frame, box, quiet, 7.4, { newest: (s) => `${s.kg} kg × ${s.reps}, 24 Dec`, since: () => "since 24 Dec 2025" });
        expect(labels.length).toBeGreaterThan(0);
        for (const t of labels) {
          const half = (t.text.length * 7.4) / 2;
          expect(t.x - half).toBeGreaterThanOrEqual(box.left);
          expect(t.x + half).toBeLessThanOrEqual(box.left + box.width);
          expect(t.y).toBeGreaterThan(box.top);
        }
      }
    }
  });
  it("includes light high-rep work after a heavy start", () => {
    const l = lift([...[0, 7, 14].flatMap((d) => [set(d, 180, 5)]), ...[300, 330, 360].map((d) => set(d, 95, 15))]);
    expect(frames(l, repRange(l.sets), 365).close.lo).toBeLessThan(95);
  });
});

describe("typo check", () => {
  const normal = Array.from({ length: 10 }, (_, i) => set(i, 60 + i, 8));
  it("holds back a kg/lb slip", () => {
    const slip = set(20, 155, 8);
    expect(splitSuspects([...normal, slip]).suspects).toEqual([slip]);
  });
  it("holds back 100 reps typed for 10", () => {
    expect(splitSuspects([...normal, set(20, 60, 100)]).suspects).toHaveLength(1);
  });
  it("lets real progress and light high-rep sets through", () => {
    expect(splitSuspects([...normal, set(20, 80, 6), set(21, 45, 30)]).suspects).toEqual([]);
  });
  it("lets one dumbbell or plate step up through", () => {
    const light = (from: number, to: number, reps: number) =>
      splitSuspects([...Array.from({ length: 10 }, (_, i) => set(i, from, reps)), set(20, to, reps)]).suspects;
    expect([light(5, 7.5, 8), light(7.5, 10, 8), light(4, 6, 12), light(6, 8, 12), light(10, 15, 8)].flat()).toEqual([]);
  });
  it("does not judge a short history", () => {
    expect(splitSuspects([set(1, 20, 8), set(2, 60, 8)]).suspects).toEqual([]);
  });
});

describe("library", () => {
  const w = (id: string, type: string, kg: number | null, reps: number | null) => ({
    id, start: "2026-01-02T10:00:00Z",
    exercises: [{ template: "t", title: "T", sets: Array.from({ length: 9 }, () => ({ t: type, kg, reps })) }],
  });
  const templates = (type: string) => new Map([["t", { id: "t", title: "T", type }]]);
  it("drops warm-ups, empty sets, assisted and timed lifts", () => {
    expect(buildLibrary([w("a", "warmup", 50, 5)], templates("weight_reps")).lifts).toEqual([]);
    expect(buildLibrary([w("a", "normal", null, 5)], templates("weight_reps")).lifts).toEqual([]);
    expect(buildLibrary([w("a", "normal", 20, 5)], templates("bodyweight_assisted_reps")).lifts).toEqual([]);
    expect(buildLibrary([w("a", "normal", 20, 5)], templates("weight_duration")).lifts).toEqual([]);
    expect(buildLibrary([w("a", "failure", 20, 5)], templates("weight_reps")).lifts).toHaveLength(1);
  });
  it("puts a held-back set on the map once restored", () => {
    const { workouts, templates: t } = sampleData();
    const before = buildLibrary(workouts, t);
    expect(before.suspects).toHaveLength(1);
    const row = before.lifts.find((l) => l.id === "S-ROW")!;
    const after = buildLibrary(workouts, t, new Set([before.suspects[0].set.id])).lifts.find((l) => l.id === "S-ROW")!;
    expect(after.sets.length).toBe(row.sets.length + 1);
  });
});

describe("units", () => {
  it("recovers round pounds from stored kilograms", () => {
    expect(weight(61.2349, "lb")).toBe("135 lb");
    expect(toUnit(61.25, "kg")).toBe(61.25);
    expect(guessUnit([135, 145, 185].map((lb) => set(1, lb / 2.2046226218, 5)))).toBe("lb");
    expect(guessUnit([60, 62.5, 100].map((kg) => set(1, kg, 5)))).toBe("kg");
  });
  it("formats calendar days", () => expect(formatDay(SAMPLE_END)).toBe("28 Dec 2026"));
});
