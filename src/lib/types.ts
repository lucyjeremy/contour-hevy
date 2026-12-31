/** One working set. `day` is a whole number of days since 1970-01-01 in the lifter's own time zone. */
export type SetRecord = {
  id: string;
  workoutId: string;
  day: number;
  kg: number;
  reps: number;
};

export type Lift = {
  id: string;
  title: string;
  muscle: string;
  /** True when the logged weight is on top of bodyweight, as in weighted pull-ups. */
  addedWeight: boolean;
  /** Working sets, oldest first. */
  sets: SetRecord[];
};

/** The only workout fields Contour keeps. Notes, photos and descriptions are dropped on the server. */
export type SlimSet = { t: string; kg: number | null; reps: number | null };
export type SlimExercise = { template: string; title: string; sets: SlimSet[] };
export type SlimWorkout = { id: string; start: string; exercises: SlimExercise[] };
export type SlimTemplate = { id: string; title: string; type: string; muscle: string };

export type Unit = "kg" | "lb";
