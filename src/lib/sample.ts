import type { SlimTemplate, SlimWorkout } from "./types";

/** Invented training log, generated from a fixed seed. The app always labels it as sample data. */
export const SAMPLE_END = 20815; // 28 Dec 2026

type Plan = {
  id: string;
  title: string;
  muscle: string;
  type?: string;
  weekday: number[];
  /** Estimated one-rep max in kg at each month, as [month, kg]. */
  max: [number, number][];
  /** Rep targets by month range. */
  phases: { until: number; reps: number[] }[];
  /** Extra strength at higher reps (positive) or lower reps (negative), as a share per rep beyond 5. */
  tilt?: [number, number][];
  step?: number;
  skip?: [number, number][];
};

const MONTHS = 18;

const PLANS: Plan[] = [
  {
    id: "S-BENCH", title: "Bench Press (Barbell)", muscle: "chest", weekday: [0, 3],
    max: [[0, 78], [5, 90], [9, 97], [13, 104], [18, 115]],
    phases: [{ until: 7, reps: [8, 8, 10, 12] }, { until: 12, reps: [5, 5, 6, 8] }, { until: 18, reps: [3, 4, 5, 5] }],
    tilt: [[0, 0], [9, 0], [18, -0.004]],
  },
  {
    id: "S-SQUAT", title: "Squat (Barbell)", muscle: "quadriceps", weekday: [1, 4],
    max: [[0, 100], [6, 128], [10, 142], [11, 142], [13, 112], [18, 131]],
    phases: [{ until: 6, reps: [8, 8, 6] }, { until: 11, reps: [5, 5, 3] }, { until: 18, reps: [8, 8, 10] }],
    skip: [[11, 12.6]],
  },
  {
    id: "S-DEAD", title: "Deadlift (Barbell)", muscle: "glutes", weekday: [4],
    max: [[0, 120], [8, 150], [18, 176]],
    phases: [{ until: 18, reps: [5, 5, 3] }],
  },
  {
    id: "S-ROW", title: "Bent Over Row (Barbell)", muscle: "upper_back", weekday: [0],
    max: [[0, 70], [7, 84], [18, 86]],
    phases: [{ until: 18, reps: [8, 8, 10] }],
  },
  {
    id: "S-PULLDOWN", title: "Lat Pulldown (Cable)", muscle: "lats", weekday: [3],
    max: [[0, 68], [9, 82], [18, 98]],
    phases: [{ until: 9, reps: [10, 10, 12] }, { until: 18, reps: [12, 12, 15] }],
    tilt: [[0, 0], [18, 0.004]],
  },
  {
    id: "S-OHP", title: "Overhead Press (Barbell)", muscle: "shoulders", weekday: [1],
    max: [[0, 48], [6, 57], [18, 62]],
    phases: [{ until: 10, reps: [8, 8, 6] }, { until: 18, reps: [5, 6, 8] }],
  },
  {
    id: "S-INCLINE", title: "Incline Bench Press (Dumbbell)", muscle: "chest", weekday: [3], step: 2,
    max: [[0, 30], [10, 38], [18, 45]],
    phases: [{ until: 18, reps: [10, 10, 8, 12] }],
  },
  {
    id: "S-RDL", title: "Romanian Deadlift (Barbell)", muscle: "hamstrings", weekday: [1],
    max: [[0, 95], [8, 118], [18, 142]],
    phases: [{ until: 18, reps: [8, 10, 10] }],
  },
  {
    id: "S-CURL", title: "Bicep Curl (Dumbbell)", muscle: "biceps", weekday: [0, 3], step: 1,
    max: [[0, 16], [9, 20], [18, 21.5]],
    phases: [{ until: 18, reps: [10, 12, 12] }],
  },
];

function random(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(points: [number, number][], x: number) {
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    if (x <= x1) return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  }
  return points[points.length - 1][1];
}

export function sampleData(): { workouts: SlimWorkout[]; templates: Map<string, SlimTemplate> } {
  const rand = random(41);
  const start = SAMPLE_END - Math.round(MONTHS * 30.4);
  const workouts: SlimWorkout[] = [];
  for (let day = start; day <= SAMPLE_END; day++) {
    const weekday = (day + 3) % 7;
    const month = ((day - start) / 30.4) as number;
    const plans = PLANS.filter(
      (p) => p.weekday.includes(weekday) && !p.skip?.some(([a, b]) => month >= a && month < b),
    );
    if (!plans.length || rand() < 0.12) continue;
    const iso = new Date(day * 864e5 + 17 * 36e5).toISOString();
    workouts.push({
      id: `sample-${day}`,
      start: iso,
      exercises: plans.map((p) => {
        const phase = p.phases.find((f) => month <= f.until) ?? p.phases[p.phases.length - 1];
        const form = lerp(p.max, month) * (0.965 + rand() * 0.035);
        const step = p.step ?? 2.5;
        const target = phase.reps[Math.floor(rand() * phase.reps.length)];
        const tilt = p.tilt ? lerp(p.tilt, month) : 0;
        const kg = Math.floor((form / (1 + target / 30)) * (1 + tilt * (target - 5)) / step) * step;
        const sets = [{ t: "warmup", kg: Math.round((kg * 0.6) / step) * step, reps: 8 }];
        for (let i = 0; i < 3; i++) sets.push({ t: "normal", kg, reps: Math.max(1, target - (rand() < 0.3 * i ? 1 : 0)) });
        // A lighter back-off set now and then fills in the high-rep side.
        if (rand() < 0.35) sets.push({ t: "normal", kg: Math.floor((kg * 0.8) / step) * step, reps: target + 3 });
        return { template: p.id, title: p.title, sets };
      }),
    });
  }
  // One pounds-for-kilograms slip, so the typo check has something to catch.
  const slip = workouts.findLast((w) => w.exercises.some((e) => e.template === "S-ROW") && w.start < "2026-10-20");
  const set = slip?.exercises.find((e) => e.template === "S-ROW")?.sets[2];
  if (set) set.kg = 155;
  const templates = new Map(
    PLANS.map((p) => [p.id, { id: p.id, title: p.title, type: p.type ?? "weight_reps", muscle: p.muscle }]),
  );
  return { workouts, templates };
}
