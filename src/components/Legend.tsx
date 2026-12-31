import { BANDS } from "@/lib/frontier";

export function Legend() {
  return (
    <div className="legend">
      <p>Colour shows when you got there</p>
      <ul>
        {BANDS.map((b, i) => (
          <li key={b.label}>
            <i className="swatch" style={{ background: `var(--band-${i})` }} />
            {b.label}
          </li>
        ))}
        <li><i className="line-key" />Best of the last 8 weeks</li>
        <li><i className="reach-key" />Within reach (estimate)</li>
        <li><i className="dot-key" />Sets you logged</li>
      </ul>
    </div>
  );
}
