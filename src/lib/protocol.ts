import type { SlimTemplate, SlimWorkout } from "./types";

/** One JSON object per line, streamed by /api/sync. */
export type SyncEvent =
  | { type: "start"; userId: string; syncedAt: string }
  | { type: "templates"; templates: SlimTemplate[] }
  | { type: "workouts"; workouts: SlimWorkout[]; deleted: string[]; page: number; pageCount: number }
  | { type: "limited"; nextPage: number }
  | { type: "revoked" }
  | { type: "failed" }
  | { type: "done" };
