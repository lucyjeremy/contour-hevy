"use client";

import { useMemo, useState } from "react";
import { areaPath, linePath, scaleX, scaleY, weightTicks, type Box, type MapModel } from "@/lib/geometry";
import type { Lift, Unit } from "@/lib/types";
import { formatDay, weight } from "@/lib/units";
import { useWidth } from "./useWidth";

type Props = {
  lift: Lift;
  model: MapModel;
  asOf: number;
  unit: Unit;
  reps: number;
  onReps: (reps: number) => void;
};

export function StrengthMap({ lift, model, asOf, unit, reps, onReps }: Props) {
  const [ref, width] = useWidth(760);
  const [hover, setHover] = useState<number | null>(null);
  const height = Math.round(Math.min(520, Math.max(320, width * 0.66)));
  const box: Box = useMemo(
    () => ({ left: 44, top: 26, width: Math.max(width - 58, 100), height: height - 74 }),
    [width, height],
  );
  const x = scaleX(model, box);
  const y = scaleY(model, box);
  const bottom = box.top + box.height;

  const dots = useMemo(() => {
    const seen = new Map<string, { reps: number; kg: number; count: number }>();
    for (const s of lift.sets) {
      if (s.day > asOf) break;
      const r = Math.min(s.reps, model.maxReps);
      const key = `${r}:${s.kg}`;
      const d = seen.get(key);
      if (d) d.count++;
      else seen.set(key, { reps: r, kg: s.kg, count: 1 });
    }
    return [...seen.values()].filter((d) => d.kg > model.lo);
  }, [lift, asOf, model.maxReps, model.lo]);

  const active = hover ?? reps;
  const record = model.record[active - 1];
  const form = model.form[active - 1];
  const reach = model.reach.find((r) => r.reps === active);
  const pick = (clientX: number, target: SVGSVGElement) => {
    const px = clientX - target.getBoundingClientRect().left;
    return Math.min(model.maxReps, Math.max(1, Math.round(((px - box.left) / box.width) * model.maxReps + 0.5)));
  };
  const step = (by: number) => onReps(Math.min(model.maxReps, Math.max(1, reps + by)));
  const spoken = record
    ? `${active} reps, record ${weight(record.kg, unit)} from ${formatDay(record.day)}`
    : `${active} reps, no sets yet`;

  const labelled = model.reach[0];
  // Sits above any other circle the text would otherwise cover.
  const labelY =
    labelled &&
    Math.min(...model.reach.filter((r) => Math.abs(x(r.reps) - x(labelled.reps)) < 45).map((r) => y(r.kg))) - 12;
  const tipLeft = x(active) + 254 > width;
  // On narrow screens every second rep count is labelled, always including the last.
  const every = box.width / model.maxReps < 22 ? 2 : 1;

  return (
    <div className="map" ref={ref}>
      <svg
        width={width}
        height={height}
        role="slider"
        tabIndex={0}
        aria-label={`Record map for ${lift.title}. Use the arrow keys to move between rep counts.`}
        aria-valuemin={1}
        aria-valuemax={model.maxReps}
        aria-valuenow={active}
        aria-valuetext={spoken}
        onPointerMove={(e) => setHover(pick(e.clientX, e.currentTarget))}
        onPointerLeave={() => setHover(null)}
        onClick={(e) => onReps(pick(e.clientX, e.currentTarget))}
        onKeyDown={(e) => {
          const by = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
          if (!by) return;
          e.preventDefault();
          step(by);
        }}
      >
        <g className="grid">
          {weightTicks(model, unit, 6).map((t) => (
            <g key={t.label}>
              <line x1={box.left} x2={box.left + box.width} y1={y(t.kg)} y2={y(t.kg)} />
              <text x={box.left - 8} y={y(t.kg) + 4} textAnchor="end">{t.label}</text>
            </g>
          ))}
          {Array.from({ length: model.maxReps }, (_, i) => i + 1).filter((r) => (model.maxReps - r) % every === 0).map((r) => (
            <text key={r} x={x(r)} y={bottom + 18} textAnchor="middle" className={r === reps ? "on" : undefined}>
              {r === model.maxReps ? `${r}+` : r}
            </text>
          ))}
          <text x={box.left - 8} y={12} textAnchor="end">{unit}</text>
          <text x={box.left + box.width / 2} y={bottom + 40} textAnchor="middle">Reps in the set</text>
        </g>

        {model.bands.map((line, i) => (
          <path key={i} className="band" style={{ fill: `var(--band-${i})` }} d={areaPath(line, model, box)} />
        ))}

        <g className="dots">
          {dots.map((d) => (
            <circle key={`${d.reps}:${d.kg}`} cx={x(d.reps)} cy={y(d.kg)} r={d.count > 8 ? 2.6 : d.count > 2 ? 2 : 1.4} />
          ))}
        </g>

        <path className="form-halo" d={linePath(model.form, model, box)} />
        <path className="form" d={linePath(model.form, model, box)} />

        <line className="cursor" x1={x(active)} x2={x(active)} y1={box.top} y2={bottom} />
        {record && <circle className="pin" cx={x(active)} cy={y(record.kg)} r={4.5} />}

        {model.reach.map((r) => (
          <circle key={r.reps} className="reach" cx={x(r.reps)} cy={y(r.kg)} r={5} />
        ))}
        {labelled && (
          <text className="reach-label" x={x(labelled.reps)} y={labelY} textAnchor="middle">
            {weight(labelled.kg, unit)} × {labelled.reps}
          </text>
        )}
        <rect className="neatline" x={box.left} y={box.top} width={box.width} height={box.height} />
      </svg>

      {hover !== null && (
        <div
          className="tip"
          style={tipLeft ? { right: width - x(active) + 14, top: box.top + 10 } : { left: x(active) + 14, top: box.top + 10 }}
        >
          {record ? (
            <>
              <strong>{weight(record.kg, unit)} × {active}</strong>
              <span>
                Record since {formatDay(record.day)}
                {record.reps !== active && `, from a set of ${record.reps}`}
              </span>
              <span>{form ? `Last 8 weeks: ${weight(form.kg, unit)}` : "Not reached in the last 8 weeks"}</span>
              {reach && <span>Within reach: {weight(reach.kg, unit)}</span>}
            </>
          ) : (
            <>
              <strong>{active} reps</strong>
              <span>No sets this long yet</span>
            </>
          )}
        </div>
      )}
    </div>
  );
}
