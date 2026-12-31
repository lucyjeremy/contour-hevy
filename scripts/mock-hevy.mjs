/**
 * A stand-in for Hevy, for working on Contour without an OAuth app.
 * Follows https://developers.hevy.com/authentication and /openapi.json for the calls Contour makes.
 * Every workout it returns is invented.
 *
 *   node scripts/mock-hevy.mjs            then set HEVY_WEB_URL and HEVY_API_URL to http://localhost:4010
 *
 * Test switches: POST /_test {"limitAfter": 20} | {"revoke": true} | {"expiresIn": 60} | {"add": true} | {"deleteLast": true} | {"big": true} | {"tokenDelay": 700}
 */
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const PORT = Number(process.env.PORT ?? 4010);
const LB = 2.2046226218;
const USER = "5c3a9b8e-1f2d-4e6a-9b7c-0d1e2f3a4b5c";
const TEMPLATES = [
  ["79D0BB3A", "Bench Press (Barbell)", "weight_reps", "chest", 135, 235],
  ["D04AC939", "Squat (Barbell)", "weight_reps", "quadriceps", 185, 315],
  ["ASSIST01", "Pull Up (Assisted)", "bodyweight_assisted_reps", "lats", 80, 30],
];

const day = 864e5;
const workout = (at, share) => ({
  id: randomUUID(),
  title: "Full body",
  routine_id: null,
  description: "PRIVATE description",
  start_time: new Date(at).toISOString(),
  end_time: new Date(at + 36e5).toISOString(),
  updated_at: new Date(at + 36e5).toISOString(),
  created_at: new Date(at + 36e5).toISOString(),
  media: [],
  exercises: TEMPLATES.map(([id, title, , , from, to], index) => {
    const reps = [5, 8, 10, 12][Math.floor(at / day) % 4];
    const lb = Math.round(((from + (to - from) * share) * (1 - (reps - 5) * 0.025)) / 5) * 5;
    return {
      index, title, notes: "PRIVATE note", pinned_notes: [], exercise_template_id: id, superset_id: null,
      sets: [0, 1, 2, 3].map((i) => ({
        index: i, type: i ? "normal" : "warmup", weight_kg: (i ? lb : lb / 2) / LB, reps,
        distance_meters: null, duration_seconds: null, rpe: null, custom_metric: null,
      })),
    };
  }),
});

/** Four and a half years of uneven training on 30 lifts. */
function bigAccount() {
  let seed = 11;
  const rand = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const lifts = Array.from({ length: 30 }, (_, i) => ({
    id: `BIG${i}`, title: `Lift ${i + 1} ${["(Barbell)", "(Dumbbell)", "(Machine)"][i % 3]}`,
    max: 40 + rand() * 120, reps: 4 + Math.floor(rand() * 9), often: 0.06 + rand() * 0.35,
  }));
  TEMPLATES.push(...lifts.map((l) => [l.id, l.title, "weight_reps", "other"]));
  const out = [];
  for (let at = Date.now() - 1640 * day; at < Date.now(); at += (1 + Math.floor(rand() * 3)) * day) {
    const w = workout(at, 0);
    w.exercises = lifts.filter((l) => rand() < l.often).map((l, index) => {
      if (rand() < 0.04) l.reps = 3 + Math.floor(rand() * 12);
      l.max *= rand() < 0.3 ? 1.004 : 1;
      const reps = rand() < 0.02 ? 25 : Math.max(1, l.reps + Math.floor(rand() * 3) - 1);
      const kg = Math.max(2.5, Math.floor((l.max * (0.92 + rand() * 0.08)) / (1 + reps / 30) / 2.5) * 2.5);
      const base = w.exercises[0].sets[1];
      return { ...w.exercises[0], index, title: l.title, exercise_template_id: l.id, sets: [0, 1, 2].map((i) => ({ ...base, index: i, weight_kg: kg, reps })) };
    });
    if (w.exercises.length) out.push(w);
  }
  return out.reverse();
}

const COUNT = 230;
let workouts = Array.from({ length: COUNT }, (_, i) => workout(Date.now() - (COUNT - i) * 3 * day, i / COUNT)).reverse();
let events = [];
const codes = new Set();
const access = new Set();
const refresh = new Set();
let calls = 0;
let limitAfter = Infinity;
let expiresIn = 3600;
let tokenDelay = 0;

const issue = () => {
  const pair = { access_token: randomUUID(), refresh_token: randomUUID() };
  access.add(pair.access_token);
  refresh.add(pair.refresh_token);
  return { ...pair, token_type: "Bearer", expires_in: expiresIn };
};

createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  const json = (status, body) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body === undefined ? "" : JSON.stringify(body));
  };
  let body = "";
  for await (const chunk of req) body += chunk;

  if (url.pathname === "/_test") {
    const t = JSON.parse(body);
    if (t.limitAfter !== undefined) { limitAfter = t.limitAfter ?? Infinity; calls = 0; }
    if (t.tokenDelay !== undefined) tokenDelay = t.tokenDelay;
    if (t.revoke) { access.clear(); refresh.clear(); }
    if (t.expiresIn) expiresIn = t.expiresIn;
    if (t.big) { workouts = bigAccount(); events = []; }
    if (t.add) { const w = workout(Date.now() - 6e4, 1.05); workouts.unshift(w); events.unshift({ at: Date.now(), type: "updated", workout: w }); }
    if (t.deleteLast) { const w = workouts.pop(); events.unshift({ at: Date.now(), type: "deleted", id: w.id, deleted_at: new Date().toISOString() }); }
    return json(200, { workouts: workouts.length, calls });
  }
  if (url.pathname === "/oauth/authorize") {
    const back = new URL(url.searchParams.get("redirect_uri"));
    const code = randomUUID();
    codes.add(code);
    back.searchParams.set("code", code);
    back.searchParams.set("state", url.searchParams.get("state"));
    res.writeHead(302, { Location: back.toString() });
    return res.end();
  }
  if (url.pathname === "/api/token" && req.method === "POST") {
    const form = new URLSearchParams(body);
    await new Promise((done) => setTimeout(done, tokenDelay));
    if (!form.get("client_id") || !form.get("client_secret")) return json(401, {});
    if (form.get("grant_type") === "authorization_code" && codes.delete(form.get("code")))
      return json(200, { ...issue(), user_id: USER, username: "mock_lifter", profile_pic: null });
    // A refresh token works once.
    if (form.get("grant_type") === "refresh_token" && refresh.delete(form.get("refresh_token"))) return json(200, issue());
    return json(400, { error: "invalid_grant" });
  }

  if (!access.has((req.headers.authorization ?? "").replace("Bearer ", ""))) return json(401);
  if (++calls > limitAfter) return json(429);
  const page = Number(url.searchParams.get("page") ?? 1);
  const size = Number(url.searchParams.get("pageSize") ?? 10);
  const paged = (items) => ({ page, page_count: Math.max(1, Math.ceil(items.length / size)), items: items.slice((page - 1) * size, page * size) });
  if (url.pathname === "/v1/workouts") {
    if (size > 10) return json(400, { error: "Invalid page size" });
    const { items, ...rest } = paged(workouts);
    return json(200, { ...rest, workouts: items });
  }
  if (url.pathname === "/v1/workouts/events") {
    const since = Date.parse(url.searchParams.get("since"));
    const { items, ...rest } = paged(events.filter((e) => e.at >= since));
    return json(200, { ...rest, events: items.map((e) => ({ ...e, at: undefined })) });
  }
  if (url.pathname === "/v1/exercise_templates") {
    const { items, ...rest } = paged(TEMPLATES);
    return json(200, {
      ...rest,
      exercise_templates: items.map(([id, title, type, muscle]) => ({
        id, title, type, primary_muscle_group: muscle, secondary_muscle_groups: [], equipment: "barbell", is_custom: false, thumbnail_url: null,
      })),
    });
  }
  json(404);
}).listen(PORT, () => console.log(`Mock Hevy on http://localhost:${PORT}`));
