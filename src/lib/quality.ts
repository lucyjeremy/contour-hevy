import type { SetRecord } from "./types";

/** Epley estimate, used only to compare sets of different lengths here. It never reaches the screen. */
const oneRepMax = (kg: number, reps: number) => (reps === 1 ? kg : kg * (1 + reps / 30));

const MIN_WORKOUTS = 7;
/** One dumbbell or plate up on a light lift can be 30%, so the jump must also be large in kilograms. */
const MIN_JUMP_KG = 10;

/**
 * A record line only ever goes up, so one mistyped set (225 kg for 225 lb, 100 reps for 10)
 * would redraw the whole map. Sets far beyond every other session are held back and shown to
 * the lifter, who can put them back.
 */
export function splitSuspects(sets: SetRecord[]): { kept: SetRecord[]; suspects: SetRecord[] } {
  const score = (s: SetRecord) => oneRepMax(s.kg, Math.min(s.reps, 15));
  const top = new Map<string, { score: number; reps: number }>();
  for (const s of sets) {
    const t = top.get(s.workoutId);
    top.set(s.workoutId, {
      score: Math.max(t?.score ?? 0, score(s)),
      reps: Math.max(t?.reps ?? 0, s.reps),
    });
  }
  if (top.size < MIN_WORKOUTS) return { kept: sets, suspects: [] };

  const byScore = [...top.entries()].sort((a, b) => b[1].score - a[1].score);
  const byReps = [...top.entries()].sort((a, b) => b[1].reps - a[1].reps);
  const bestOther = (id: string) => (byScore[0][0] === id ? byScore[1][1].score : byScore[0][1].score);
  const repsOther = (id: string) => (byReps[0][0] === id ? byReps[1][1].reps : byReps[0][1].reps);

  const kept: SetRecord[] = [];
  const suspects: SetRecord[] = [];
  for (const s of sets) {
    const rival = bestOther(s.workoutId);
    const tooStrong = score(s) > rival * 1.3 && score(s) - rival > MIN_JUMP_KG;
    const tooMany = s.reps > 40 && s.reps > repsOther(s.workoutId) * 3;
    (tooStrong || tooMany ? suspects : kept).push(s);
  }
  return { kept, suspects };
}
