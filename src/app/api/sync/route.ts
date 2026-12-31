import { eventPage, RateLimited, templatePage, workoutPage } from "@/lib/hevy/api";
import { freshAccessToken, readSession, Revoked } from "@/lib/hevy/session";
import type { SyncEvent } from "@/lib/protocol";

const BATCH = 4;

/**
 * Streams the lifter's workouts straight from Hevy to their browser.
 * ?since=ISO   only changes after that moment
 * ?page=N      resume a first load that stopped early
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams;
  const since = query.get("since");
  const firstPage = Math.max(1, Number(query.get("page")) || 1);
  if (since && Number.isNaN(Date.parse(since))) return new Response("Bad since", { status: 400 });

  const session = await readSession();
  if (!session?.userId) return new Response("Not connected", { status: 401 });
  const userId = session.userId;

  let token: string;
  try {
    token = await freshAccessToken(session);
  } catch (error) {
    if (error instanceof Revoked) {
      session.destroy();
      return new Response("Not connected", { status: 401 });
    }
    return new Response("Hevy did not answer", { status: 502 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const send = (event: SyncEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      let next = firstPage;
      try {
        // Taken before the first request, so anything saved during the load shows up as an event next time.
        send({ type: "start", userId, syncedAt: new Date().toISOString() });

        const sendTemplates = async () => {
          for (let page = 1, count = 1; page <= count; page++) {
            const r = await templatePage(token, page);
            count = r.pageCount;
            send({ type: "templates", templates: r.templates });
          }
        };
        if (!since && firstPage === 1) await sendTemplates();

        let changed = false;
        const load = async (page: number) =>
          since ? eventPage(token, since, page) : { ...(await workoutPage(token, page)), deleted: [] };
        const emit = (page: number, r: Awaited<ReturnType<typeof load>>) => {
          changed ||= r.workouts.length > 0;
          send({ type: "workouts", workouts: r.workouts, deleted: r.deleted, page, pageCount: r.pageCount });
        };

        const first = await load(next);
        emit(next, first);
        next++;
        while (next <= first.pageCount) {
          const pages = Array.from({ length: Math.min(BATCH, first.pageCount - next + 1) }, (_, i) => next + i);
          const results = await Promise.all(pages.map(load));
          results.forEach((r, i) => emit(pages[i], r));
          next += pages.length;
        }
        // A changed workout may use an exercise this browser has not seen.
        if (since && changed) await sendTemplates();
        send({ type: "done" });
      } catch (error) {
        if (error instanceof RateLimited) send({ type: "limited" });
        else if (error instanceof Revoked) send({ type: "revoked" });
        else {
          console.error("Sync failed:", error instanceof Error ? error.message : "unknown");
          send({ type: "failed" });
        }
      }
      controller.close();
    },
  });
  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store", "X-Accel-Buffering": "no" },
  });
}
