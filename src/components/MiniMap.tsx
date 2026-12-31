import { areaPath, type Box, type MapModel } from "@/lib/geometry";

const BOX: Box = { left: 0, top: 0, width: 220, height: 132 };

export function MiniMap({ model }: { model: MapModel }) {
  return (
    <svg className="mini" viewBox={`0 0 ${BOX.width} ${BOX.height}`} aria-hidden="true">
      {model.bands.map((line, i) => (
        <path key={i} className="band" style={{ fill: `var(--band-${i})` }} d={areaPath(line, model, BOX)} />
      ))}
    </svg>
  );
}
