"use client";

import { useMemo, useState } from "react";
import {
  areaPath, edgeLabels, linePath, scaleX, scaleY, weightTicks, type Box, type Frame, type MapModel,
} from "@/lib/geometry";
import type { Lift, Unit } from "@/lib/types";
import { milestones } from "@/lib/frontier";
import { formatDay, plural, toUnit, weight } from "@/lib/units";
import { useEased } from "./useEased";
import { useSize } from "./useSize";

type Props = {
  lift: Lift;
  model: MapModel;
  frame: Frame;
  /** The rep count the lift opens on, which gets the main label. */
  focus: number | null;
  quiet: number[];
  asOf: number;
  unit: Unit;
  reps: number;
  onReps: (reps: number) => void;
  /** While history plays the map shows only itself. */
  bare: boolean;
};

const BARS = 26;

export function StrengthMap({ lift, model, frame: goal, focus, quiet, asOf, unit, reps, onReps, bare }: Props) {
  const [ref, { width, windowHeight, text }] = useSize(760);
  const [hover, setHover] = useState<number | null>(null);
  const frame = { lo: useEased(goal.lo, lift.id), hi: useEased(goal.hi, lift.id) };
  const { range, record, form, recent } = model;
  const count = range.to - range.from + 1;
  // On a laptop the whole map should fit on the first screen, under the intro.
  const height = Math.round(Math.max(322, Math.min(470, width * 0.6, windowHeight - 352)) + 60 * (text - 1));
  const box: Box = useMemo(
    () => ({ left: 42 * text, top: 20 * text, width: Math.max(width - 42 * text - 2, 100), height: height - 26 - 76 * text }),
    [width, height, text],
  );
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const bottom = box.top + box.height;
  const barsAt = bottom + 26 * text + BARS;
  const column = box.width / count;

  const active = Math.min(Math.max(hover ?? reps, range.from), range.to);
  const held = record[active - 1];
  const tallest = Math.max(1, ...recent.slice(range.from - 1));
  const pick = (clientX: number, target: SVGSVGElement) => {
    const px = clientX - target.getBoundingClientRect().left - box.left;
    return Math.min(range.to, Math.max(range.from, range.from + Math.floor(px / column)));
  };
  const name = (r: number) => (r === range.to && range.open ? `${r}+` : String(r));

  const readout = useMemo(() => {
    const label = `${active} ${active === 1 ? "rep" : "reps"}`;
    if (!held) return { label, value: lift.addedWeight ? "No weighted sets this long yet" : "No sets this long yet", rest: "" };
    const before = milestones(lift.sets, active, asOf)[1]?.set.kg;
    const now = form[active - 1];
    const sets = recent[active - 1];
    return {
      label,
      value: weight(held.kg, unit),
      rest: [
        `Set ${formatDay(held.day)}${held.reps === active ? "" : ` in a set of ${held.reps}`}${before ? `, was ${toUnit(before, unit)}` : ""}.`,
        sets
          ? `Last 8 weeks: ${plural(sets, "set")}${now ? `, best ${toUnit(now.kg, unit)}` : ""}.`
          : `Last 8 weeks: no sets of ${active}${now ? `, but ${weight(now.kg, unit)} in a longer set` : ""}.`,
      ].join(" "),
    };
  }, [active, held, lift, asOf, form, recent, unit]);

  const labels = bare
    ? []
    : edgeLabels(model, frame, box, focus, quiet, 7.4 * text, {
        record: (s) => `${weight(s.kg, unit)} × ${s.reps}, ${formatDay(s.day, asOf - s.day > 300)}`,
        since: (d) => `since ${formatDay(d, asOf - d > 300)}`,
      });

  return (
    <div className="map" ref={ref}>
      <p className={bare ? "readout off" : "readout"}>
        <span>{readout.label}</span> <strong>{readout.value}</strong> <span>{readout.rest}</span>
      </p>
      <svg
        width={width}
        height={height}
        role="slider"
        tabIndex={0}
        aria-label={`Record map for ${lift.title}. Use the arrow keys to move between rep counts.`}
        aria-valuemin={range.from}
        aria-valuemax={range.to}
        aria-valuenow={active}
        aria-valuetext={`${readout.label}, ${readout.value}. ${readout.rest}`}
        onPointerMove={(e) => setHover(pick(e.clientX, e.currentTarget))}
        onPointerLeave={() => setHover(null)}
        onPointerUp={(e) => onReps(pick(e.clientX, e.currentTarget))}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
          if (!by) return;
          e.preventDefault();
          setHover(null);
          onReps(Math.min(range.to, Math.max(range.from, active + by)));
        }}
      >
        <g className="grid">
          <text x={box.left - 8} y={box.top - 8} textAnchor="end">{unit}</text>
          {weightTicks(frame, unit, 5).map((t) => (
            <g key={t.label}>
              <line x1={box.left} x2={box.left + box.width} y1={y(t.kg)} y2={y(t.kg)} />
              <text x={box.left - 8} y={y(t.kg) + 4} textAnchor="end">{t.label}</text>
            </g>
          ))}
        </g>

        {model.bands.map((line, i) => (
          <path key={i} className="band" style={{ fill: `var(--band-${i})` }} d={areaPath(line, range, frame, box)} />
        ))}
        <path className="edge" d={linePath(record, range, frame, box)} />
        <path className="form" d={linePath(form, range, frame, box)} />

        {!bare && (
          <>
            <line className="cursor" x1={x(active)} x2={x(active)} y1={held ? y(held.kg) : box.top} y2={bottom} />
            {held && <circle className="pin" cx={x(active)} cy={y(held.kg)} r={4.5} />}
          </>
        )}
        {labels.map((l) => (
          <g key={l.text} className="edge-label">
            {l.leader && <line x1={l.dot.x} x2={l.dot.x} y1={l.y + 4} y2={l.dot.y} />}
            <circle cx={l.dot.x} cy={l.dot.y} r={3} />
            <text x={l.x} y={l.y}>{l.text}</text>
          </g>
        ))}
        {bare && (
          <text className="clock" x={box.left + box.width - 4} y={box.top + 34} textAnchor="end">{formatDay(asOf)}</text>
        )}

        <line className="base" x1={box.left} x2={box.left + box.width} y1={bottom} y2={bottom} />
        <g className="grid">
          <text x={box.left - 8} y={bottom + 18 * text} textAnchor="end">reps</text>
          {Array.from({ length: count }, (_, i) => range.from + i)
            .filter((r) => (range.to - r) % (column < 21 * text ? 2 : 1) === 0)
            .map((r) => (
              <text key={r} x={x(r)} y={bottom + 18 * text} textAnchor="middle" className={r === active && !bare ? "on" : undefined}>
                {name(r)}
              </text>
            ))}
          <text x={box.left - 8} y={barsAt} textAnchor="end">sets</text>
          <line x1={box.left} x2={box.left + box.width} y1={barsAt} y2={barsAt} />
          <text x={box.left} y={barsAt + 20 * text}>Bars: your sets in the last 8 weeks</text>
        </g>
        <g className="bars">
          {recent.map((n, i) => {
            if (!n || i + 1 < range.from) return null;
            const w = Math.min(24, column * 0.62);
            const h = Math.max(3, (n / tallest) * BARS);
            const r = Math.min(4, h, w / 2);
            const left = x(i + 1) - w / 2;
            return (
              <path
                key={i}
                d={`M${left} ${barsAt}v${-(h - r)}q0 ${-r} ${r} ${-r}h${w - 2 * r}q${r} 0 ${r} ${r}v${h - r}Z`}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
