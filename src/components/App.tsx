"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { earlierChapter, findingFor, overview, type Finding } from "@/lib/finding";
import { repRange } from "@/lib/frontier";
import { frames, mapModel } from "@/lib/geometry";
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

const GROUPS: { title: string; has: (f: Finding) => boolean }[] = [
  { title: "Growing at the heavy end", has: (f) => f.state === "partly" && f.side === "heavy" },
  { title: "Growing in the middle", has: (f) => f.state === "partly" && f.side === "middle" },
  { title: "Growing at the high-rep end", has: (f) => f.state === "partly" && f.side === "high" },
  { title: "Growing nearly everywhere", has: (f) => f.state === "across" || (f.state === "partly" && f.side === "all") },
  { title: "Just started", has: (f) => f.state === "started" },
  { title: "Nothing new in 3 months", has: (f) => f.state === "quiet" },
  { title: "Not trained in 8 weeks", has: (f) => f.state === "resting" },
  { title: "Not started yet", has: (f) => f.state === "none" },
];

/** One stretch of a playback: a sweep between two dates, or a stop to read a sentence. */
type Scene = { from: number; to: number; ms: number; say: string[] };

const utcDay = (iso: string) => Math.floor(Date.parse(iso) / 864e5);

export function App() {
  const [unitChoice, setUnitChoice] = useState<Unit | null>(null);
  const [restored, setRestored] = useState<ReadonlySet<string>>(new Set());
  const [liftChoice, setLiftChoice] = useState<string | null>(null);
  const [repsChoice, setRepsChoice] = useState<number | null>(null);
  const [asOfChoice, setAsOf] = useState<number | null>(null);
  const [scenes, setScenes] = useState<Scene[] | null>(null);
  const [caption, setCaption] = useState<string[]>([]);
  const [allTiles, setAllTiles] = useState(false);
  const [table, setTable] = useState(false);
  const playing = scenes !== null;
  const heading = useRef<HTMLHeadingElement>(null);
  const listHeading = useRef<HTMLHeadingElement>(null);
  const stage = useRef<HTMLDivElement>(null);

  const forget = useCallback(() => {
    // The sample's own sets aren't anyone's data, so that choice can stay.
    setRestored((ids) => {
      const kept = [...ids].filter((id) => id.startsWith("sample-"));
      localStorage.setItem("contour-restored", JSON.stringify(kept));
      return new Set(kept);
    });
    setLiftChoice(null);
    setRepsChoice(null);
    setAsOf(null);
    setScenes(null);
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
  const findings = useMemo(
    () => new Map(library.lifts.map((lift) => [lift.id, findingFor(lift, shapes.get(lift.id)!.range, resting, unit)])),
    [library, shapes, resting, unit],
  );
  const groups = useMemo(() => {
    const tiles = library.lifts
      .slice(0, allTiles ? undefined : FIRST_TILES)
      .map((lift) => ({ lift, finding: findings.get(lift.id)!, model: mapModel(lift, shapes.get(lift.id)!.range, resting) }));
    return GROUPS.map((g) => ({ title: g.title, tiles: tiles.filter((t) => g.has(t.finding)) })).filter((g) => g.tiles.length);
  }, [library, findings, shapes, resting, allTiles]);

  /** Opens on a lift where one side moved and another didn't, since that is what the map is for. */
  const opening = useMemo(() => {
    if (sample) return SAMPLE_LIFT;
    const top = library.lifts.slice(0, 8);
    const state = (s: Finding["state"]) => top.find((l) => findingFor(l, shapes.get(l.id)!.range, end, "kg").state === s);
    return (state("partly") ?? state("across") ?? top[0]).id;
  }, [sample, library, shapes, end]);

  const lift = library.lifts.find((l) => l.id === liftChoice) ?? library.lifts.find((l) => l.id === opening) ?? library.lifts[0];
  const { range, whole, close } = shapes.get(lift.id)!;
  const model = useMemo(() => mapModel(lift, range, asOf), [lift, range, asOf]);
  const finding = findings.get(lift.id)!;
  const atEnd = useMemo(() => findingFor(lift, range, end, unit), [lift, range, end, unit]);
  const reps = Math.min(Math.max(repsChoice ?? atEnd.focus ?? range.from, range.from), range.to);
  const done = lift.sets.filter((s) => s.day <= resting);
  const suspects = library.suspects.filter((s) => s.liftId === lift.id);
  const canPlay = start < end;

  /** Stops any playback at a date, or at today. A frame that was already queued sees the new run and does nothing. */
  const run = useRef(0);
  const halt = useCallback((day: number | null) => {
    run.current++;
    setScenes(null);
    setAsOf(day);
  }, []);
  const playFrom = (from: number) => {
    const sweep = { from, to: end, ms: PLAY_MS * ((end - from) / (end - start)) };
    setScenes([{ ...sweep, say: [`Every record since ${formatDay(start)}.`] }]);
  };

  useEffect(() => {
    if (!scenes) return;
    const mine = ++run.current;
    const began = performance.now();
    let current = -1;
    let frame = requestAnimationFrame(function tick(now) {
      if (run.current !== mine) return;
      let at = Math.max(0, now - began);
      let i = 0;
      while (i < scenes.length && at >= scenes[i].ms) at -= scenes[i++].ms;
      if (i === scenes.length) return halt(null);
      const { from, to, ms, say } = scenes[i];
      if (i !== current) setCaption(say);
      current = i;
      setAsOf(Math.round(from + (to - from) * (at / ms)));
      frame = requestAnimationFrame(tick);
    });
    return () => cancelAnimationFrame(frame);
  }, [scenes, halt]);

  /**
   * The first time someone sees the sample, and again the first time they see their own lifts,
   * the map grows once. If this lift used to grow somewhere else, it stops there on the way.
   */
  const opener = useMemo((): Scene[] => {
    const before = earlierChapter(lift, range, end, unit);
    const say = [`Every record since ${formatDay(start)}.`];
    if (before === null) return [{ from: start, to: end, ms: 3500, say }];
    return [
      { from: start, to: before, ms: 2000, say },
      { from: before, to: before, ms: 2600, say: findingFor(lift, range, before, unit).headline },
      { from: before, to: end, ms: 1800, say: ["And since then:"] },
    ];
  }, [lift, range, start, end, unit]);
  const ready = checked && !progress && canPlay && (!user || !sample);
  const latest = useRef(opener);
  useEffect(() => {
    latest.current = opener;
  }, [opener]);
  useEffect(() => {
    const key = sample ? "contour-seen-sample" : "contour-seen-own";
    if (!ready || !stage.current || localStorage.getItem(key)) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const listening = new AbortController();
    const finish = (e: Event) => {
      listening.abort();
      // Pause and the slider mean what they say, so their date stays.
      if (!(e.target instanceof Element && e.target.closest(".controls"))) halt(null);
    };
    const watch = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        watch.disconnect();
        localStorage.setItem(key, "1");
        setScenes(latest.current);
        for (const type of ["pointerdown", "keydown", "wheel"])
          addEventListener(type, finish, { signal: listening.signal, passive: true });
        setTimeout(() => listening.abort(), latest.current.reduce((sum, s) => sum + s.ms, 0));
      },
      { threshold: 0.6 },
    );
    watch.observe(stage.current);
    return () => {
      watch.disconnect();
      listening.abort();
    };
  }, [ready, sample, halt]);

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
    halt(null);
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
        {(progress || notice) && (
          <p className={progress && log ? "notice toast" : "notice"} role="status">{progress ?? notice}</p>
        )}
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
                The most you&apos;ve lifted at every rep count. Orange is new in the last 3 months. Older ground fades.
              </p>
              <a className="primary" href="/api/auth/login">Connect Hevy</a>
              <p className="small">
                Read-only. <Link href="/privacy">Where your data goes</Link>
              </p>
            </div>
          </section>
        )}

        <section className="controls" aria-label="Date">
          <button type="button" disabled={!canPlay} onClick={() => (playing ? halt(asOf) : playFrom(asOf >= end - 7 ? start : asOf))}>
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
              halt(Number(e.target.value) >= end ? null : Number(e.target.value));
            }}
          />
          <output aria-live="off">{formatDay(asOf)}</output>
        </section>

        <article className={`sheet${playing ? " playing" : ""}${asOfChoice !== null ? " past" : ""}`}>
          <div className="sheet-head">
            <h2 ref={heading} tabIndex={-1}>
              {lift.title}
              {sample && <span> (sample data)</span>}
            </h2>
            <div className="finding">
              <p>{finding.headline.map((sentence) => <span key={sentence}>{sentence} </span>)}</p>
              {playing && <p className="caption">{caption.map((sentence) => <span key={sentence}>{sentence} </span>)}</p>}
            </div>
            <p className="detail">
              {finding.detail}
              {lift.addedWeight && " Weight is what you added to bodyweight."}
            </p>
          </div>
          <div className="sheet-map" ref={stage}>
            <StrengthMap
              lift={lift}
              model={model}
              frame={playing || asOfChoice !== null ? whole : close}
              focus={finding.focus}
              quiet={finding.quiet}
              asOf={asOf}
              unit={unit}
              reps={reps}
              onReps={setRepsChoice}
              bare={playing}
            />
          </div>
          <Legend />
          <CoreSample lift={lift} reps={reps} asOf={resting} unit={unit} />
          <div className="sheet-notes">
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
            <div className="actions">
              <button
                type="button"
                disabled={playing}
                onClick={() => savePoster({ lift, model, frame: asOfChoice === null ? close : whole, finding, asOf, unit, sample })}
              >
                Save as image
              </button>
              <button type="button" aria-expanded={table} onClick={() => setTable(!table)}>
                {table ? "Hide table" : "Show as table"}
              </button>
              {done.length > 0 && <p className="small">{plural(done.length, "working set")} since {formatDay(done[0].day)}</p>}
            </div>
            {table && <RecordTable model={model} unit={unit} />}
          </div>
        </article>

        <section className="atlas">
          <h2 ref={listHeading} tabIndex={-1}>{sample ? "Lifts in the sample" : "Your lifts"}</h2>
          <p>{overview([...findings.values()])}</p>
          <div className="groups">
            {groups.map((g) => (
              <section key={g.title}>
                <h3>{g.title}</h3>
                <ul>
                  {g.tiles.map((t) => (
                    <li key={t.lift.id}>
                      <button type="button" aria-pressed={t.lift === lift} onClick={() => openLift(t.lift.id)}>
                        <MiniMap model={t.model} frame={shapes.get(t.lift.id)![asOfChoice === null || playing ? "close" : "whole"]} />
                        <strong>{t.lift.title}</strong>
                        <span>{t.finding.short}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
          {!allTiles && library.lifts.length > FIRST_TILES && (
            <button
              type="button"
              className="more"
              onClick={() => {
                setAllTiles(true);
                listHeading.current?.focus();
              }}
            >
              Show all {library.lifts.length} lifts
            </button>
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
