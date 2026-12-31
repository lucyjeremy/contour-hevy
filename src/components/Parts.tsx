import { BANDS, bandOf, milestones } from "@/lib/frontier";
import { areaPath, linePath, type Box, type Frame, type MapModel } from "@/lib/geometry";
import type { Lift, Unit } from "@/lib/types";
import { formatDay, toUnit, weight } from "@/lib/units";

const MINI: Box = { left: 0, top: 4, width: 220, height: 112 };

export function MiniMap({ model, frame }: { model: MapModel; frame: Frame }) {
  return (
    <svg className="mini" viewBox={`0 0 ${MINI.width} 138`} aria-hidden="true">
      {model.bands.map((line, i) => (
        <path key={i} className="band" style={{ fill: `var(--band-${i})` }} d={areaPath(line, model.range, frame, MINI)} />
      ))}
      <path className="edge" d={linePath(model.record, model.range, frame, MINI)} />
      <line x1={0} x2={MINI.width} y1={116} y2={116} />
      <text x={0} y={134}>{model.range.from}</text>
      <text x={MINI.width} y={134} textAnchor="end">{model.range.to}{model.range.open && "+"} reps</text>
    </svg>
  );
}

export function Legend() {
  return (
    <div className="legend">
      <p>When you set each record</p>
      <ol>
        {BANDS.map((b, i) => (
          <li key={b.label}>
            <i style={{ background: `var(--band-${i})` }} />
            {b.label}
          </li>
        ))}
      </ol>
      <p className="dash"><i />Best of the last 8 weeks, if lower</p>
    </div>
  );
}

const SHOWN = 6;

/** Every step the record took at one rep count: a straight-down cut through the map. */
export function CoreSample({ lift, reps, asOf, unit }: { lift: Lift; reps: number; asOf: number; unit: Unit }) {
  const steps = milestones(lift.sets, reps, asOf);
  const first = steps[steps.length - 1];
  return (
    <section className="core">
      <h3>Records at {reps} {reps === 1 ? "rep" : "reps"}</h3>
      {!first ? (
        <p>No {lift.addedWeight && "weighted "}sets of {reps} or more yet.</p>
      ) : (
        <ol>
          {steps.slice(0, SHOWN).map((step) => (
            <li key={step.set.id}>
              <i className="swatch" style={{ background: `var(--band-${bandOf(step.set.day, asOf)})` }} />
              <strong>{weight(step.set.kg, unit)}</strong>
              <span>{formatDay(step.set.day)}</span>
              <span className="gain">{step === first ? "first" : `+${toUnit(step.gain, unit)}`}</span>
            </li>
          ))}
        </ol>
      )}
      {steps.length > SHOWN && (
        <p>{steps.length - SHOWN} earlier, starting at {weight(first.set.kg, unit)} on {formatDay(first.set.day)}</p>
      )}
    </section>
  );
}

export function RecordTable({ model, unit }: { model: MapModel; unit: Unit }) {
  const { range, record, form, recent } = model;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Reps</th><th>Record</th><th>Set on</th><th>From</th><th>Best, 8 weeks</th><th>Sets, 8 weeks</th></tr>
        </thead>
        <tbody>
          {record.map((h, i) => (
            <tr key={i}>
              <th scope="row">{i + 1 === range.to && range.open ? `${i + 1}+` : i + 1}</th>
              <td>{h ? weight(h.kg, unit) : "–"}</td>
              <td>{h ? formatDay(h.day) : "–"}</td>
              <td>{h ? `${weight(h.kg, unit)} × ${h.reps}` : "–"}</td>
              <td>{form[i] ? weight(form[i].kg, unit) : "–"}</td>
              <td>{recent[i]}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
