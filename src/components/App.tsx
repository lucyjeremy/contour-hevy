"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { findingFor, type State } from "@/lib/finding";
import { recordLine, repRange } from "@/lib/frontier";
import { frames, lastMove, mapModel } from "@/lib/geometry";
import { buildLibrary } from "@/lib/lifts";
import { savePoster } from "@/lib/poster";
import { SAMPLE_END, sampleData } from "@/lib/sample";
import type { Unit } from "@/lib/types";
import { formatDay, guessUnit, localDay, plural, weight } from "@/lib/units";
import { CoreSample, Legend, MiniMap, RecordTable } from "./Parts";
import { StrengthMap } from "./StrengthMap";
import { useAccount } from "./useAccount";

const SAMPLE = sampleData();
const SAMPLE_LIFT = "S-SQUAT";
const FIRST_TILES = 12;
const PLAY_MS = 6000;
const ORDER: State[] = ["across", "partly", "started", "quiet", "resting", "none"];
const utcDay = (iso: string) => Math.floor(Date.parse(iso) / 864e5);

export function App() {
  const [unitChoice, setUnitChoice] = useState<Unit | null>(null);
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());
  const [liftChoice, setLiftChoice] = useState<string | null>(null);
  const [repsChoice, setRepsChoice] = useState<number | null>(null);
  const [asOfChoice, setAsOf] = useState<number | null>(null);
  const [playing, setPlaying] = useState(false);
  const [byCount, setByCount] = useState(false);
  const [allTiles, setAllTiles] = useState(false);
  const [table, setTable] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const forget = useCallback(() => {
    localStorage.removeItem("contour-restored");
    setRestored(new Set());
    setLiftChoice(null);
    setRepsChoice(null);
    setAsOf(null);
    setPlaying(false);
  }, []);
  const { checked, user, log, progress, notice, refresh, disconnect } = useAccount(forget);

  useEffect(() => {
    const read = requestAnimationFrame(() => {
      const unit = localStorage.getItem("contour-unit");
      if (unit === "kg" || unit === "lb") setUnitChoice(unit);
      try {
        setRestored(new Set(JSON.parse(localStorage.getItem("contour-restored") ?? "[]")));
      } catch {
        localStorage.removeItem("contour-restored");
      }
    });
    return () => cancelAnimationFrame(read);
  }, []);

  const own = useMemo(() => (log ? buildLibrary(log.workouts, log.templates, restored) : null), [log, restored]);
  const sample = !own?.lifts.length;
  const library = useMemo(
    () => (sample ? buildLibrary(SAMPLE.workouts, SAMPLE.templates, restored, utcDay) : own!),
    [sample, own, restored],
  );

  const end = sample ? SAMPLE_END : localDay(Date.now());
  const start = useMemo(() => Math.min(...library.lifts.map((l) => l.sets[0].day)), [library]);
  const asOf = Math.min(asOfChoice ?? end, end);
  // Only the main map moves while history plays. Everything else waits at the last day.
  const resting = playing ? end : asOf;
  const unit = unitChoice ?? guessUnit(library.lifts.flatMap((l) => l.sets.slice(-40)));

  const shapes = useMemo(
    () => new Map(library.lifts.map((lift) => {
      const range = repRange(lift.sets);
      return [lift.id, { range, ...frames(lift, range, end) }];
    })),
    [library, end],
  );
  const tiles = useMemo(
    () => library.lifts.slice(0, allTiles ? undefined : FIRST_TILES).map((lift) => {
      const { range } = shapes.get(lift.id)!;
      return { lift, model: mapModel(lift, range, resting), finding: findingFor(lift, range, resting, unit) };
    }),
    [library, shapes, resting, unit, allTiles],
  );
  const ordered = useMemo(
    () => (byCount ? tiles : tiles.toSorted((a, b) => ORDER.indexOf(a.finding.state) - ORDER.indexOf(b.finding.state))),
    [tiles, byCount],
  );

  /** Opens on a lift where one side moved and another didn't, since that is what the map is for. */
  const opening = useMemo(() => {
    if (sample) return SAMPLE_LIFT;
    const top = library.lifts.slice(0, 8);
    const state = (s: State) => top.find((l) => findingFor(l, shapes.get(l.id)!.range, end, "kg").state === s);
    return (state("partly") ?? state("across") ?? top[0]).id;
  }, [sample, library, shapes, end]);

  const lift = library.lifts.find((l) => l.id === liftChoice) ?? library.lifts.find((l) => l.id === opening) ?? library.lifts[0];
  const { range, whole, close } = shapes.get(lift.id)!;
  const model = useMemo(() => mapModel(lift, range, asOf), [lift, range, asOf]);
  const finding = useMemo(() => findingFor(lift, range, resting, unit), [lift, range, resting, unit]);
  const atEnd = useMemo(() => findingFor(lift, range, end, unit), [lift, range, end, unit]);
  const reps = Math.min(
    Math.max(repsChoice ?? lastMove(recordLine(lift.sets, range.to, end), atEnd.quiet) ?? atEnd.fresh[0] ?? range.from, range.from),
    range.to,
  );
  const done = lift.sets.filter((s) => s.day <= resting);
  const suspects = library.suspects.filter((s) => s.liftId === lift.id);
  const canPlay = start < end;

  useEffect(() => {
    if (!playing) return;
    const began = performance.now();
    const from = asOf >= end - 7 ? start : asOf;
    const length = PLAY_MS * ((end - from) / (end - start));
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

  // The first time someone sees the sample, and again the first time they see their own map, play it once.
  const ready = checked && !progress && canPlay && (!user || !sample);
  useEffect(() => {
    const key = sample ? "contour-seen-sample" : "contour-seen-own";
    if (!ready || !stage.current || localStorage.getItem(key)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const finish = (e: Event) => {
      if (e.target instanceof Element && e.target.closest(".controls")) return;
      stop.abort();
      setPlaying(false);
      setAsOf(null);
    };
    const stop = new AbortController();
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        localStorage.setItem(key, "1");
        setPlaying(true);
        for (const type of ["pointerdown", "keydown", "wheel"])
          addEventListener(type, finish, { signal: stop.signal, passive: true });
        setTimeout(() => stop.abort(), PLAY_MS);
      },
      { threshold: 0.6 },
    );
    watch.observe(stage.current);
    return () => watch.disconnect();
  }, [ready, sample]);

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
  const openLift = (id: string) => {
    setLiftChoice(id);
    setRepsChoice(null);
    heading.current?.focus({ preventScroll: true });
    heading.current?.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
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
            <details className="menu">
              <summary>{user.username || "Account"}</summary>
              <div onClick={(e) => e.currentTarget.parentElement?.removeAttribute("open")}>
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
              </div>
            </details>
          )}
        </div>
      </header>

      <main>
        {(progress || notice) && <p className="notice" role="status">{progress ?? notice}</p>}
        {user && log?.complete && sample && !progress && !notice && (
          <p className="notice">
            None of your lifts has 8 working sets with weight and reps yet, so this is a sample map. Yours appears once one does.
          </p>
        )}

        {!user && (
          <section className="intro">
            <h1>See which side of your strength is still growing</h1>
            <div>
              <p>
                Contour maps the most you&apos;ve lifted at every rep count. Orange is new in the last 3 months. Older ground
                fades.
              </p>
              <a className="primary" href="/api/auth/login">Connect Hevy</a>
              <p className="small">
                Reads your workouts and exercises. Can&apos;t change anything in Hevy.{" "}
                <Link href="/privacy">Where your data goes</Link>
              </p>
            </div>
          </section>
        )}

        <section className="controls" aria-label="Date">
          <button type="button" disabled={!canPlay} onClick={() => setPlaying(!playing)}>
            {playing ? "Pause" : "Play history"}
          </button>
          <input
            type="range"
            min={start}
            max={end}
            value={asOf}
            disabled={!canPlay}
            aria-label="Date shown on the maps"
            aria-valuetext={formatDay(asOf)}
            onChange={(e) => {
              setPlaying(false);
              setAsOf(Number(e.target.value) >= end ? null : Number(e.target.value));
            }}
          />
          <output aria-live="off">{formatDay(asOf)}</output>
        </section>

        <article className={playing ? "sheet playing" : "sheet"}>
          <div className="sheet-head">
            <h2 ref={heading} tabIndex={-1}>
              {lift.title}
              {sample && <span> (sample data)</span>}
            </h2>
            <div className="finding">
              <p>{finding.headline.map((sentence) => <span key={sentence}>{sentence} </span>)}</p>
              {playing && <p className="year" aria-hidden="true">{formatDay(asOf)}</p>}
            </div>
            <p className="detail">
              {finding.detail && `${finding.detail} `}
              {done.length > 0 &&
                `${plural(done.length, "working set")} since ${formatDay(done[0].day)}.`}
              {lift.addedWeight && " Weight is what you added to bodyweight."}
            </p>
          </div>
          <div className="sheet-map" ref={stage}>
            <StrengthMap
              lift={lift}
              model={model}
              frame={playing || asOfChoice !== null ? whole : close}
              quiet={finding.quiet}
              asOf={asOf}
              unit={unit}
              reps={reps}
              onReps={setRepsChoice}
              bare={playing}
            />
          </div>
          <div className="sheet-side">
            <CoreSample lift={lift} reps={reps} asOf={resting} unit={unit} />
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
          </div>
          <div className="sheet-foot">
            <Legend />
            <div className="actions">
              <button
                type="button"
                onClick={() => savePoster({ lift, model, frame: asOfChoice === null ? close : whole, finding, asOf, unit, sample })}
              >
                Save as image
              </button>
              <button type="button" aria-expanded={table} onClick={() => setTable(!table)}>
                {table ? "Hide table" : "Show as table"}
              </button>
            </div>
            {table && <RecordTable model={model} unit={unit} />}
          </div>
        </article>

        <section className="atlas">
          <div className="atlas-head">
            <h2>{sample ? "Lifts in the sample" : "Your lifts"}</h2>
            <label>
              <input type="checkbox" checked={byCount} onChange={(e) => setByCount(e.target.checked)} /> Most trained first
            </label>
          </div>
          <ul>
            {ordered.map((t) => (
              <li key={t.lift.id}>
                <button type="button" aria-pressed={t.lift === lift} onClick={() => openLift(t.lift.id)}>
                  <MiniMap model={t.model} frame={asOfChoice === null || playing ? shapes.get(t.lift.id)!.close : shapes.get(t.lift.id)!.whole} />
                  <strong>{t.lift.title}</strong>
                  <span>{t.finding.short}</span>
                </button>
              </li>
            ))}
          </ul>
          {!allTiles && library.lifts.length > FIRST_TILES && (
            <button type="button" className="more" onClick={() => setAllTiles(true)}>Show all {library.lifts.length} lifts</button>
          )}
          <p className="small">
            Lifts with at least 8 working sets that have weight and reps. Assisted, timed, distance and unweighted bodyweight work
            is left out.
          </p>
        </section>

        <section className="how">
          <h2>How to read it</h2>
          <dl>
            <div>
              <dt>Every line is something you lifted</dt>
              <dd>
                The edge marks the heaviest set you logged for that many reps or more. There&apos;s no score and no formula. Warm-up
                sets don&apos;t count.
              </dd>
            </div>
            <div>
              <dt>No orange has two meanings</dt>
              <dd>
                Check the bars under the map. With bars, you&apos;re training that rep count without a new record. Without, you
                haven&apos;t gone there in 8 weeks.
              </dd>
            </div>
            <div>
              <dt>The weight axis is zoomed in</dt>
              <dd>It starts just under your records from a year ago, so read the numbers on it. While history plays, it shows the full range.</dd>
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
