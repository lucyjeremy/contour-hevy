import { describe, expect, it } from "vitest";
import { bandLines, bandOf, formLine, milestones, recordLine, repAxis, withinReach } from "./frontier";
import { mapModel } from "./geometry";
import { buildLibrary } from "./lifts";
import { fieldNotes } from "./notes";
import { splitSuspects } from "./quality";
import { SAMPLE_END, sampleData } from "./sample";
import type { Lift, SetRecord } from "./types";
import { formatDay, guessUnit, toUnit, weight } from "./units";

let n = 0;
const set = (day: number, kg: number, reps: number, workoutId = `w${day}`): SetRecord => ({ id: `s${n++}`, workoutId, day, kg, reps });
const lift = (sets: SetRecord[], extra: Partial<Lift> = {}): Lift => ({ id: "x", title: "X", muscle: "chest", addedWeight: false, sets, ...extra });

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

describe("within reach", () => {
  it("suggests a weight above the record and under the estimate", () => {
    const r = withinReach(lift([set(1, 60, 10), set(90, 90, 5)]), 12, 100, "kg");
    expect(r.length).toBeGreaterThan(0);
    for (const x of r) {
      expect(x.kg).toBeGreaterThan(x.record);
      expect(x.kg).toBeLessThanOrEqual(x.estimate * 0.95 + 1e-9);
      expect(Math.abs(x.reps - 5)).toBeLessThanOrEqual(4);
    }
  });
  it("moves in the jumps the lifter's own weights use", () => {
    const curls = lift([set(1, 12, 10), set(20, 13, 10), set(40, 14, 10), set(60, 15, 10), set(90, 16, 10)]);
    for (const x of withinReach(curls, 12, 100, "kg")) expect(Number.isInteger(x.kg)).toBe(true);
  });
  it("keeps every suggestion inside the frame on any date", () => {
    const { workouts, templates } = sampleData();
    for (const l of buildLibrary(workouts, templates).lifts)
      for (let asOf = SAMPLE_END - 500; asOf <= SAMPLE_END; asOf += 25) {
        const m = mapModel(l, repAxis(l.sets), asOf, SAMPLE_END, "kg");
        for (const r of m.reach) expect(r.kg).toBeLessThan(m.hi);
      }
  });
  it("stays quiet without recent sets or with added bodyweight", () => {
    expect(withinReach(lift([set(1, 90, 5)]), 12, 100, "kg")).toEqual([]);
    expect(withinReach(lift([set(1, 20, 10), set(90, 40, 5)], { addedWeight: true }), 12, 100, "kg")).toEqual([]);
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
  it("does not judge a short history", () => {
    expect(splitSuspects([set(1, 20, 8), set(2, 60, 8)]).suspects).toEqual([]);
  });
});

describe("library", () => {
  const w = (id: string, type: string, kg: number | null, reps: number | null) => ({
    id, start: "2026-01-02T10:00:00Z",
    exercises: [{ template: "t", title: "T", sets: Array.from({ length: 9 }, () => ({ t: type, kg, reps })) }],
  });
  const templates = (type: string) => new Map([["t", { id: "t", title: "T", type, muscle: "chest" }]]);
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

describe("units and notes", () => {
  it("recovers round pounds from stored kilograms", () => {
    expect(weight(61.2349, "lb")).toBe("135 lb");
    expect(toUnit(61.25, "kg")).toBe(61.25);
    expect(guessUnit([135, 145, 185].map((lb) => set(1, lb / 2.2046226218, 5)))).toBe("lb");
    expect(guessUnit([60, 62.5, 100].map((kg) => set(1, kg, 5)))).toBe("kg");
  });
  it("formats calendar days", () => expect(formatDay(SAMPLE_END)).toBe("28 Dec 2026"));
  it("says what the sample was built to show", () => {
    const { workouts, templates } = sampleData();
    const { lifts } = buildLibrary(workouts, templates);
    const notes = (id: string) => {
      const l = lifts.find((x) => x.id === id)!;
      return fieldNotes(l, repAxis(l.sets), SAMPLE_END, "kg").map((x) => x.title + " " + x.body);
    };
    expect(notes("S-BENCH").join()).toMatch(/heavy side is pulling ahead/);
    expect(notes("S-SQUAT").join()).toMatch(/Below your best/);
  });
});
