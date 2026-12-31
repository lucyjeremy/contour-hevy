import { bandOf, milestones } from "@/lib/frontier";
import type { Lift, Unit } from "@/lib/types";
import { formatDay, toUnit, weight } from "@/lib/units";

const SHOWN = 6;

/** Every step the record took at one rep count: a straight-down cut through the map. */
export function CoreSample({ lift, reps, asOf, unit }: { lift: Lift; reps: number; asOf: number; unit: Unit }) {
  const steps = milestones(lift.sets, reps, asOf);
  return (
    <section className="core" aria-live="polite">
      <h3>Records at {reps} {reps === 1 ? "rep" : "reps"}</h3>
      {steps.length === 0 ? (
        <p>No sets of {reps} or more yet. Click another rep count on the map.</p>
      ) : (
        <ol>
          {steps.slice(0, SHOWN).map(({ set, gain }, i) => (
            <li key={set.id}>
              <i className="swatch" style={{ background: `var(--band-${bandOf(set.day, asOf)})` }} />
              <strong>{weight(set.kg, unit)}</strong>
              <span>{formatDay(set.day)}</span>
              <span className="gain">{i === steps.length - 1 ? "first" : `+${toUnit(gain, unit)}`}</span>
            </li>
          ))}
        </ol>
      )}
      {steps.length > SHOWN && (
        <p>
          {steps.length - SHOWN} earlier, starting at {weight(steps[steps.length - 1].set.kg, unit)} on{" "}
          {formatDay(steps[steps.length - 1].set.day)}
        </p>
      )}
    </section>
  );
}
