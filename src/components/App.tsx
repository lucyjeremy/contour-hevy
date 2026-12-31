"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { recordLine, repAxis } from "@/lib/frontier";
import { mapModel } from "@/lib/geometry";
import { buildLibrary } from "@/lib/lifts";
import { fieldNotes } from "@/lib/notes";
import { savePoster } from "@/lib/poster";
import { SAMPLE_END, sampleData } from "@/lib/sample";
import { loadLocal, sync, wipeLocal } from "@/lib/store";
import type { SlimTemplate, SlimWorkout, Unit } from "@/lib/types";
import { formatDay, guessUnit, localDay, plural, weight } from "@/lib/units";
import { CoreSample } from "./CoreSample";
import { Legend } from "./Legend";
import { MiniMap } from "./MiniMap";
import { RecordTable } from "./RecordTable";
import { StrengthMap } from "./StrengthMap";

type Log = { workouts: SlimWorkout[]; templates: Map<string, SlimTemplate> };
type User = { id: string; username: string };
type Sort = "sets" | "recent" | "still";

const SAMPLE: Log = sampleData();

const RESULTS: Record<string, string> = {
  declined: "Nothing was connected. You can keep looking around the sample map.",
  failed: "Hevy didn't finish connecting. Try the button again.",
  unavailable: "Connecting to Hevy isn't switched on for this copy of Contour yet. The sample map works.",
};

export function App() {
  const [user, setUser] = useState<User | null>(null);
  const [log, setLog] = useState<Log | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [unitChoice, setUnitChoice] = useState<Unit | null>(null);
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());
  const [liftId, setLiftId] = useState<string | null>(null);
  const [repsChoice, setRepsChoice] = useState<number | null>(null);
  const [asOfChoice, setAsOf] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [sort, setSort] = useState<Sort>("sets");
  const [table, setTable] = useState(false);
  const sheet = useRef<HTMLElement>(null);

  const disconnect = useCallback(async (message: string) => {
    await Promise.all([fetch("/api/auth/logout", { method: "POST" }), wipeLocal()]);
    localStorage.removeItem("contour-restored");
    setUser(null);
    setLog(null);
    setProgress(null);
    setLiftId(null);
    setAsOf(null);
    setRestored(new Set());
    setNotice(message);
  }, []);

  const refresh = useCallback(
    async (id: string) => {
      setProgress("Checking Hevy for new workouts");
      const result = await sync(id, (page, count) => setProgress(`Loading page ${page} of ${count} from Hevy`)).catch(
        () => "failed" as const,
      );
      if (result === "revoked") {
        await disconnect("Hevy says Contour is no longer connected, so your workouts were removed from this browser.");
        return;
      }
      setLog(await loadLocal(id));
      setProgress(null);
      setNotice(
        result === "limited"
          ? "Hevy's request limit was reached before everything loaded. Press Refresh in 5 minutes to get the rest."
          : result === "failed"
            ? "Couldn't reach Hevy. You're seeing what was loaded last time."
            : null,
      );
    },
    [disconnect],
  );

  useEffect(() => {
    let gone = false;
    (async () => {
      const result = new URLSearchParams(location.search).get("connect");
      if (result) history.replaceState(null, "", location.pathname);
      const savedUnit = localStorage.getItem("contour-unit");
      const savedRestored: string[] = JSON.parse(localStorage.getItem("contour-restored") ?? "[]");
      const me: { user: User | null } | null = await fetch("/api/me").then((r) => (r.ok ? r.json() : null), () => null);
      if (gone) return;
      if (savedUnit === "kg" || savedUnit === "lb") setUnitChoice(savedUnit);
      setRestored(new Set(savedRestored));
      if (result && RESULTS[result]) setNotice(RESULTS[result]);
      if (!me?.user) return;
      setUser(me.user);
      setLog(await loadLocal(me.user.id));
      if (!gone) await refresh(me.user.id);
    })();
    return () => {
      gone = true;
    };
  }, [refresh]);

  const own = useMemo(() => (log ? buildLibrary(log.workouts, log.templates, restored) : null), [log, restored]);
  const sample = !own?.lifts.length;
  const library = useMemo(
    () => (sample ? buildLibrary(SAMPLE.workouts, SAMPLE.templates, restored, (iso) => Math.floor(Date.parse(iso) / 864e5)) : own!),
    [sample, own, restored],
  );

  const end = sample ? SAMPLE_END : localDay(Date.now());
  const start = useMemo(() => Math.min(...library.lifts.map((l) => l.sets[0].day)), [library]);
  const asOf = Math.min(asOfChoice ?? end, end);
  const unit = unitChoice ?? guessUnit(library.lifts.flatMap((l) => l.sets.slice(-40)));

  const atlas = useMemo(() => {
    const rows = library.lifts.map((lift) => {
      const maxReps = repAxis(lift.sets);
      const newest = Math.max(...recordLine(lift.sets, maxReps, asOf).map((h) => h?.day ?? -Infinity));
      return { lift, maxReps, newest, model: mapModel(lift, maxReps, asOf, end, unit) };
    });
    if (sort === "recent") rows.sort((a, b) => b.newest - a.newest);
    if (sort === "still") rows.sort((a, b) => a.newest - b.newest);
    return rows;
  }, [library, asOf, end, unit, sort]);

  const current = atlas.find((r) => r.lift.id === liftId) ?? atlas.find((r) => r.lift === library.lifts[0])!;
  const { lift, maxReps, model } = current;
  const notes = useMemo(() => fieldNotes(lift, maxReps, asOf, unit), [lift, maxReps, asOf, unit]);
  const reps = Math.min(repsChoice ?? notes.find((n) => n.reps)?.reps ?? 5, maxReps);
  const done = lift.sets.filter((s) => s.day <= asOf);
  const suspects = library.suspects.filter((s) => s.liftId === lift.id);

  useEffect(() => {
    if (!playing) return;
    const began = performance.now();
    const from = asOf >= end - 7 ? start : asOf;
    const length = 9000 * ((end - from) / (end - start));
    let frame = requestAnimationFrame(function tick(now) {
      const t = Math.min(1, Math.max(0, now - began) / length);
      setAsOf(t === 1 ? null : Math.round(from + (end - from) * t));
      if (t === 1) setPlaying(false);
      else frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
    // Reads the date once, when play starts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const chooseUnit = (u: Unit) => {
    setUnitChoice(u);
    localStorage.setItem("contour-unit", u);
  };
  const toggleRestored = (id: string) => {
    const next = new Set(restored);
    if (!next.delete(id)) next.add(id);
    setRestored(next);
    localStorage.setItem("contour-restored", JSON.stringify([...next]));
  };

  return (
    <>
      <header className="top">
        <p className="brand">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <path d="M2 30V5c8 0 10 7 15 12s13 5 13 13Z" style={{ fill: "var(--band-0)" }} />
            <path d="M2 30V12c6 0 8 5 12 9s9 4 9 9Z" style={{ fill: "var(--band-2)" }} />
            <path d="M2 30V20c4 0 5 3 7 5s5 2 5 5Z" style={{ fill: "var(--band-4)" }} />
          </svg>
          Contour <span>for Hevy</span>
        </p>
        <div className="top-end">
          <div className="units" role="group" aria-label="Weight unit">
            {(["kg", "lb"] as const).map((u) => (
              <button key={u} type="button" aria-pressed={unit === u} onClick={() => chooseUnit(u)}>{u}</button>
            ))}
          </div>
          {user && (
            <>
              <button type="button" disabled={progress !== null} onClick={() => refresh(user.id)}>Refresh</button>
              <button
                type="button"
                onClick={() =>
                  disconnect(
                    "Signed out, and your workouts were removed from this browser. To end access fully, remove Contour in your Hevy profile settings under “Apps and AI plugins”.",
                  )
                }
              >
                Disconnect
              </button>
            </>
          )}
        </div>
      </header>

      <main>
        {(progress || notice) && <p className="notice" role="status">{progress ?? notice}</p>}

        {!user && (
          <section className="intro">
            <h1>See which side of your strength is still growing</h1>
            <div>
              <p>
                Contour draws the edge of everything you&apos;ve lifted: the most weight at every rep count. Fresh records
                show up as a rim of strong colour along that edge. A side with no rim has stalled.
              </p>
              {/* A route handler, not a page: it must be a full navigation. */}
              <a className="primary" href="/api/auth/login">Connect Hevy</a>
              <p className="small">
                Contour can read your workouts and exercises. It can&apos;t change anything in Hevy.{" "}
                <Link href="/privacy">Where your data goes</Link>
              </p>
            </div>
          </section>
        )}
        {user && log && sample && !progress && (
          <p className="notice">
            None of your lifts has 8 working sets with weight and reps yet, so this is a sample map. Yours appears once one does.
          </p>
        )}

        <section className="controls" aria-label="Date shown on every map">
          <button type="button" onClick={() => setPlaying(!playing)}>{playing ? "Pause" : "Play history"}</button>
          <input
            type="range"
            min={start}
            max={end}
            value={asOf}
            aria-label="Date"
            aria-valuetext={formatDay(asOf)}
            onChange={(e) => {
              setPlaying(false);
              setAsOf(Number(e.target.value) >= end ? null : Number(e.target.value));
            }}
          />
          <output>{formatDay(asOf)}</output>
        </section>

        <article className="sheet" ref={sheet}>
          <div className="sheet-head">
            <h2>{lift.title}</h2>
            <p>
              {sample && <b>Sample data. </b>}
              {done.length
                ? `${plural(done.length, "working set")} in ${plural(new Set(done.map((s) => s.workoutId)).size, "workout")} since ${formatDay(done[0].day)}`
                : `First trained ${formatDay(lift.sets[0].day)}`}
              {lift.addedWeight && ". Weight is what you added to bodyweight"}
            </p>
          </div>
          <div className="sheet-map">
            <StrengthMap lift={lift} model={model} asOf={asOf} unit={unit} reps={reps} onReps={setRepsChoice} />
            <Legend />
            <div className="actions">
              <button type="button" onClick={() => savePoster(lift, model, asOf, unit, sample)}>Save as image</button>
              <button type="button" aria-expanded={table} onClick={() => setTable(!table)}>
                {table ? "Hide table" : "Show as table"}
              </button>
            </div>
          </div>
          <div className="sheet-side">
            {notes.map((n) => (
              <section key={n.kind} className={`note ${n.kind}`}>
                <h3>{n.title}</h3>
                <p>{n.body}</p>
              </section>
            ))}
            {suspects.map(({ set }) => (
              <section key={set.id} className="note">
                <h3>{restored.has(set.id) ? "Put back on the map" : "Left off the map"}</h3>
                <p>
                  {weight(set.kg, unit)} × {set.reps} on {formatDay(set.day)} is far beyond every other session, so it may be a
                  typo.
                </p>
                <button type="button" onClick={() => toggleRestored(set.id)}>
                  {restored.has(set.id) ? "Leave it off" : "It's real, put it back"}
                </button>
              </section>
            ))}
            <CoreSample lift={lift} reps={reps} asOf={asOf} unit={unit} />
          </div>
          {table && <RecordTable model={model} unit={unit} />}
        </article>

        <section className="atlas">
          <div className="atlas-head">
            <h2>{sample ? "All lifts in the sample" : "All your lifts"}</h2>
            <label>
              Sort by{" "}
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                <option value="sets">Most trained</option>
                <option value="recent">Newest record</option>
                <option value="still">Longest without a record</option>
              </select>
            </label>
          </div>
          <ul>
            {atlas.map((r) => (
              <li key={r.lift.id}>
                <button
                  type="button"
                  aria-pressed={r.lift === lift}
                  onClick={() => {
                    setLiftId(r.lift.id);
                    setRepsChoice(null);
                    sheet.current?.scrollIntoView({
                      block: "start",
                      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
                    });
                  }}
                >
                  <MiniMap model={r.model} />
                  <strong>{r.lift.title}</strong>
                  <span>{Number.isFinite(r.newest) ? `Newest record ${formatDay(r.newest)}` : "Not started yet"}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>

        <section className="how">
          <h2>How to read it</h2>
          <dl>
            <div>
              <dt>The edge is a fact, not a score</dt>
              <dd>At each rep count it marks the heaviest set you logged for that many reps or more. Warm-up sets don&apos;t count.</dd>
            </div>
            <div>
              <dt>The orange line is recent form</dt>
              <dd>The same edge, using only the last 8 weeks. Below the record can mean fatigue, a break, or just a different plan.</dd>
            </div>
            <div>
              <dt>Open circles are estimates</dt>
              <dd>
                They come from the Epley formula on your best recent set, less 5%. They stay within 4 reps of that set and never
                suggest singles or doubles.
              </dd>
            </div>
            <div>
              <dt>What it can&apos;t know</dt>
              <dd>Form, range of motion, rest, or whether two gyms&apos; machines weigh the same. If you log those differently, the edge shifts too.</dd>
            </div>
          </dl>
        </section>
      </main>

      <footer>
        <p>Contour is an independent companion app. Hevy doesn&apos;t make, run or endorse it.</p>
        <Link href="/privacy">Privacy</Link>
      </footer>
    </>
  );
}
