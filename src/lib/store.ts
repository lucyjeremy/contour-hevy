import { deleteDB, openDB, type DBSchema } from "idb";
import type { SyncEvent } from "./protocol";
import type { SlimTemplate, SlimWorkout } from "./types";

/** The lifter's copy of their own data. It stays in this browser. */
interface Schema extends DBSchema {
  workouts: { key: string; value: SlimWorkout };
  templates: { key: string; value: SlimTemplate };
  meta: { key: string; value: string };
}

const NAME = "contour";
const LOCK = "contour-sync";

const open = () =>
  openDB<Schema>(NAME, 1, {
    upgrade(db) {
      db.createObjectStore("workouts", { keyPath: "id" });
      db.createObjectStore("templates", { keyPath: "id" });
      db.createObjectStore("meta");
    },
    blocking: (_a, _b, event) => (event.target as IDBDatabase).close(),
  });

export type Log = {
  workouts: SlimWorkout[];
  templates: Map<string, SlimTemplate>;
  /** False while a first load has only brought part of the history. */
  complete: boolean;
};

export async function loadLocal(userId: string): Promise<Log | null> {
  const db = await open();
  try {
    if ((await db.get("meta", "userId")) !== userId) return null;
    const [workouts, templates, syncedAt] = await Promise.all([
      db.getAll("workouts"), db.getAll("templates"), db.get("meta", "syncedAt"),
    ]);
    return { workouts, templates: new Map(templates.map((t) => [t.id, t])), complete: Boolean(syncedAt) };
  } finally {
    db.close();
  }
}

export const wipeLocal = () => deleteDB(NAME);

/** Runs alone across tabs, so two tabs never spend the same refresh token and signing out comes last. */
export const alone = async <T>(work: () => Promise<T>, signal?: AbortSignal): Promise<T> =>
  await navigator.locks.request(LOCK, { signal }, work);

export type SyncResult = "done" | "limited" | "signed-out" | "revoked" | "failed";
type Progress = (page: number, pageCount: number) => void;

export const sync = (userId: string, signal: AbortSignal, onProgress: Progress) =>
  alone(() => run(userId, signal, onProgress), signal);

async function run(userId: string, signal: AbortSignal, onProgress: Progress): Promise<SyncResult> {
  const db = await open();
  try {
    if ((await db.get("meta", "userId")) !== userId) {
      await Promise.all([db.clear("workouts"), db.clear("templates"), db.clear("meta")]);
      await db.put("meta", userId, "userId");
    }
    const since = await db.get("meta", "syncedAt");
    const resume = since ? undefined : await db.get("meta", "nextPage");
    const query = since ? `?since=${encodeURIComponent(since)}` : resume ? `?page=${resume}` : "";
    const res = await fetch(`/api/sync${query}`, { signal });
    if (res.status === 401) return (await res.text()) === "revoked" ? "revoked" : "signed-out";
    if (!res.ok || !res.body) return "failed";

    let startedAt = "";
    let buffer = "";
    // Events arrive newest first, so the first word on a workout is the latest one.
    const seen = new Set<string>();
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return "failed";
      buffer += value;
      const lines = buffer.split("\n");
      buffer = lines.pop() ?? "";
      for (const line of lines) {
        const event: SyncEvent = JSON.parse(line);
        if (event.type === "start") {
          if (event.userId !== userId) return "failed";
          // A resumed load keeps the moment the first attempt began.
          startedAt = since ? event.syncedAt : ((await db.get("meta", "startedAt")) ?? event.syncedAt);
          if (!since) await db.put("meta", startedAt, "startedAt");
        } else if (event.type === "templates") {
          const tx = db.transaction("templates", "readwrite");
          await Promise.all([...event.templates.map((t) => tx.store.put(t)), tx.done]);
        } else if (event.type === "workouts") {
          const deleted = event.deleted.filter((id) => !seen.has(id));
          deleted.forEach((id) => seen.add(id));
          const updated = event.workouts.filter((w) => !seen.has(w.id));
          updated.forEach((w) => seen.add(w.id));
          const tx = db.transaction(["workouts", "meta"], "readwrite");
          const workouts = tx.objectStore("workouts");
          await Promise.all([
            ...deleted.map((id) => workouts.delete(id)),
            ...updated.map((w) => workouts.put(w)),
            // Saved with the page itself, so any interruption can resume. It repeats this page,
            // because a deletion in the meantime moves workouts up by one.
            since ? undefined : tx.objectStore("meta").put(String(event.page), "nextPage"),
            tx.done,
          ]);
          onProgress(event.page, event.pageCount);
        } else if (event.type === "done") {
          await db.put("meta", startedAt, "syncedAt");
          await Promise.all([db.delete("meta", "nextPage"), db.delete("meta", "startedAt")]);
          // Whatever changed between the first attempt and this one is still missing.
          return resume ? await run(userId, signal, onProgress) : "done";
        } else return event.type;
      }
    }
  } finally {
    db.close();
  }
}
