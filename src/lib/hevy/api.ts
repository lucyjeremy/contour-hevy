import "server-only";
import type { SlimTemplate, SlimWorkout } from "../types";
import { HEVY_API } from "./config";
import { Revoked } from "./session";

export class RateLimited extends Error {}

async function get<T>(path: string, token: string): Promise<T> {
  const res = await fetch(`${HEVY_API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
    cache: "no-store",
    signal: AbortSignal.timeout(20_000),
  });
  if (res.status === 401 || res.status === 403) throw new Revoked(`Hevy answered ${res.status}`);
  if (res.status === 429) throw new RateLimited();
  if (!res.ok) throw new Error(`Hevy answered ${res.status} for ${path.split("?")[0]}`);
  return res.json();
}

type ApiWorkout = {
  id: string;
  start_time: string;
  exercises: {
    title: string;
    exercise_template_id: string;
    sets: { type: string; weight_kg: number | null; reps: number | null }[];
  }[];
};

/** Drops everything the map does not need, so notes, photos and descriptions never reach the browser. */
export const slim = (w: ApiWorkout): SlimWorkout => ({
  id: w.id,
  start: w.start_time,
  exercises: w.exercises.map((e) => ({
    template: e.exercise_template_id,
    title: e.title,
    sets: e.sets.map((s) => ({ t: s.type, kg: s.weight_kg, reps: s.reps })),
  })),
});

export async function workoutPage(token: string, page: number) {
  const r = await get<{ page_count: number; workouts: ApiWorkout[] }>(
    `/v1/workouts?page=${page}&pageSize=10`,
    token,
  );
  return { pageCount: r.page_count, workouts: r.workouts.map(slim) };
}

type ApiEvent = { type: "updated"; workout: ApiWorkout } | { type: "deleted"; id: string };

export async function eventPage(token: string, since: string, page: number) {
  const r = await get<{ page_count: number; events: ApiEvent[] }>(
    `/v1/workouts/events?since=${encodeURIComponent(since)}&page=${page}&pageSize=10`,
    token,
  );
  return {
    pageCount: r.page_count,
    workouts: r.events.flatMap((e) => (e.type === "updated" ? [slim(e.workout)] : [])),
    deleted: r.events.flatMap((e) => (e.type === "deleted" ? [e.id] : [])),
  };
}

export async function templatePage(token: string, page: number) {
  const r = await get<{
    page_count: number;
    exercise_templates: { id: string; title: string; type: string; primary_muscle_group: string }[];
  }>(`/v1/exercise_templates?page=${page}&pageSize=100`, token);
  const templates: SlimTemplate[] = r.exercise_templates.map((t) => ({
    id: t.id,
    title: t.title,
    type: t.type,
    muscle: t.primary_muscle_group,
  }));
  return { pageCount: r.page_count, templates };
}
