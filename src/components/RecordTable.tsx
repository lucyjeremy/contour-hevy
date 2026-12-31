import type { MapModel } from "@/lib/geometry";
import type { Unit } from "@/lib/types";
import { formatDay, weight } from "@/lib/units";

export function RecordTable({ model, unit }: { model: MapModel; unit: Unit }) {
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr><th>Reps</th><th>Record</th><th>Set on</th><th>From</th><th>Last 8 weeks</th><th>Within reach</th></tr>
        </thead>
        <tbody>
          {model.record.map((h, i) => {
            const form = model.form[i];
            const reach = model.reach.find((r) => r.reps === i + 1);
            return (
              <tr key={i}>
                <th scope="row">{i + 1 === model.maxReps ? `${i + 1}+` : i + 1}</th>
                <td>{h ? weight(h.kg, unit) : "–"}</td>
                <td>{h ? formatDay(h.day) : "–"}</td>
                <td>{h ? `${weight(h.kg, unit)} × ${h.reps}` : "–"}</td>
                <td>{form ? weight(form.kg, unit) : "–"}</td>
                <td>{reach ? weight(reach.kg, unit) : "–"}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
