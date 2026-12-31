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
const open = () =>
  openDB<Schema>(NAME, 1, {
    upgrade(db) {
      db.createObjectStore("workouts", { keyPath: "id" });
      db.createObjectStore("templates", { keyPath: "id" });
      db.createObjectStore("meta");
    },
    blocking: (_a, _b, event) => (event.target as IDBDatabase).close(),
  });

export async function loadLocal(userId: string) {
  const db = await open();
  try {
    if ((await db.get("meta", "userId")) !== userId) return null;
    const [workouts, templates] = await Promise.all([db.getAll("workouts"), db.getAll("templates")]);
    return { workouts, templates: new Map(templates.map((t) => [t.id, t])) };
  } finally {
    db.close();
  }
}

export const wipeLocal = () => deleteDB(NAME);

export type SyncResult = "done" | "limited" | "revoked" | "failed";

/** Pulls new data into the browser. A lock keeps two tabs from using the same refresh token. */
export async function sync(
  userId: string,
  onProgress: (page: number, pageCount: number) => void,
): Promise<SyncResult> {
  return await navigator.locks.request("contour-sync", () => run(userId, onProgress));
}

async function run(userId: string, onProgress: (page: number, pageCount: number) => void): Promise<SyncResult> {
  const db = await open();
  try {
    if ((await db.get("meta", "userId")) !== userId) {
      await Promise.all([db.clear("workouts"), db.clear("templates"), db.clear("meta")]);
      await db.put("meta", userId, "userId");
    }
    const since = await db.get("meta", "syncedAt");
    const resume = await db.get("meta", "nextPage");
    const query = since ? `?since=${encodeURIComponent(since)}` : resume ? `?page=${resume}` : "";
    const res = await fetch(`/api/sync${query}`);
    if (res.status === 401) return "revoked";
    if (!res.ok || !res.body) return "failed";

    let startedAt = "";
    let buffer = "";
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
          startedAt = (await db.get("meta", "startedAt")) ?? event.syncedAt;
          if (since) startedAt = event.syncedAt;
          else await db.put("meta", startedAt, "startedAt");
        } else if (event.type === "templates") {
          const tx = db.transaction("templates", "readwrite");
          await Promise.all([...event.templates.map((t) => tx.store.put(t)), tx.done]);
        } else if (event.type === "workouts") {
          const tx = db.transaction("workouts", "readwrite");
          await Promise.all([
            ...event.workouts.map((w) => tx.store.put(w)),
            ...event.deleted.map((id) => tx.store.delete(id)),
            tx.done,
          ]);
          onProgress(event.page, event.pageCount);
        } else if (event.type === "limited") {
          if (!since) await db.put("meta", String(event.nextPage), "nextPage");
          return "limited";
        } else if (event.type === "done") {
          await db.put("meta", startedAt, "syncedAt");
          await Promise.all([db.delete("meta", "nextPage"), db.delete("meta", "startedAt")]);
          return "done";
        } else return event.type;
      }
    }
  } finally {
    db.close();
  }
}
