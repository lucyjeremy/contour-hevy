import { splitSuspects } from "./quality";
import type { Lift, SetRecord, SlimTemplate, SlimWorkout } from "./types";
import { localDay } from "./units";

export type Library = { lifts: Lift[]; suspects: { liftId: string; title: string; set: SetRecord }[] };

const MIN_SETS = 8;

/** Assistance makes a lift easier as the number grows, and timed work has no reps. Neither fits this map. */
const fits = (type: string | undefined) => !type || !/assist|duration|distance/.test(type);

export function buildLibrary(
  workouts: SlimWorkout[],
  templates: Map<string, SlimTemplate>,
  restored: ReadonlySet<string> = new Set(),
  toDay: (iso: string) => number = localDay,
): Library {
  const byLift = new Map<string, Lift>();
  const ordered = [...workouts].sort((a, b) => a.start.localeCompare(b.start));
  for (const w of ordered) {
    const day = toDay(w.start);
    w.exercises.forEach((ex, xi) => {
      const template = templates.get(ex.template);
      if (!fits(template?.type)) return;
      ex.sets.forEach((s, si) => {
        if (s.t === "warmup" || !s.kg || !s.reps || s.kg <= 0 || s.reps < 1) return;
        let lift = byLift.get(ex.template);
        if (!lift) {
          lift = {
            id: ex.template,
            title: template?.title ?? ex.title,
            muscle: template?.muscle ?? "other",
            addedWeight: /bodyweight/.test(template?.type ?? ""),
            sets: [],
          };
          byLift.set(ex.template, lift);
        }
        lift.sets.push({ id: `${w.id}:${xi}:${si}`, workoutId: w.id, day, kg: s.kg, reps: Math.floor(s.reps) });
      });
    });
  }

  const lifts: Lift[] = [];
  const suspects: Library["suspects"] = [];
  for (const lift of byLift.values()) {
    if (lift.sets.length < MIN_SETS) continue;
    const split = splitSuspects(lift.sets);
    for (const set of split.suspects) suspects.push({ liftId: lift.id, title: lift.title, set });
    const back = new Set(split.suspects.filter((s) => !restored.has(s.id)).map((s) => s.id));
    lifts.push({ ...lift, sets: lift.sets.filter((s) => !back.has(s.id)) });
  }
  lifts.sort((a, b) => b.sets.length - a.sets.length || a.title.localeCompare(b.title));
  return { lifts, suspects };
}
