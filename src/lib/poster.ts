import { BANDS } from "./frontier";
import { areaPath, linePath, scaleX, scaleY, weightTicks, type MapModel } from "./geometry";
import type { Lift, Unit } from "./types";
import { formatDay, plural } from "./units";

/** Draws the map as a 1080 × 1350 image in the browser. Nothing is uploaded. */
export async function savePoster(lift: Lift, model: MapModel, asOf: number, unit: Unit, sample: boolean) {
  await Promise.all(["800 64px", "400 28px", "600 28px"].map((f) => document.fonts.load(`${f} "Overpass Variable"`)));
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const canvas = document.createElement("canvas");
  canvas.width = 1080;
  canvas.height = 1350;
  const c = canvas.getContext("2d")!;
  const font = (weight: number, size: number) => (c.font = `${weight} ${size}px "Overpass Variable", sans-serif`);
  c.fillStyle = color("--paper");
  c.fillRect(0, 0, 1080, 1350);

  c.fillStyle = color("--ink");
  let size = 68;
  do font(800, size);
  while (c.measureText(lift.title).width > 952 && (size -= 2) > 30);
  c.fillText(lift.title, 64, 124);
  const sets = lift.sets.filter((s) => s.day <= asOf);
  c.fillStyle = color("--ink-2");
  font(400, 29);
  c.fillText(
    `${plural(sets.length, "working set")}, ${formatDay(sets[0]?.day ?? asOf)} to ${formatDay(asOf)}${sample ? " (sample data)" : ""}`,
    64, 176,
  );

  const box = { left: 124, top: 232, width: 892, height: 800 };
  const x = scaleX(model, box);
  const y = scaleY(model, box);
  font(400, 26);
  c.strokeStyle = color("--rule");
  c.lineWidth = 2;
  for (const t of weightTicks(model, unit, 6)) {
    c.beginPath();
    c.moveTo(box.left, y(t.kg));
    c.lineTo(box.left + box.width, y(t.kg));
    c.stroke();
    c.textAlign = "right";
    c.fillText(t.label, box.left - 14, y(t.kg) + 9);
  }
  c.fillText(unit, box.left - 14, box.top - 14);
  c.textAlign = "center";
  for (let r = 1; r <= model.maxReps; r++) c.fillText(r === model.maxReps ? `${r}+` : String(r), x(r), box.top + box.height + 40);
  c.fillText("Reps in the set", box.left + box.width / 2, box.top + box.height + 84);
  c.textAlign = "left";

  model.bands.forEach((line, i) => {
    const path = new Path2D(areaPath(line, model, box));
    c.fillStyle = color(`--band-${i}`);
    c.fill(path);
    c.strokeStyle = color("--paper");
    c.lineWidth = 3;
    c.stroke(path);
  });
  const form = new Path2D(linePath(model.form, model, box));
  c.lineJoin = "round";
  c.strokeStyle = color("--paper");
  c.lineWidth = 10;
  c.stroke(form);
  c.strokeStyle = color("--accent");
  c.lineWidth = 5;
  c.stroke(form);
  c.strokeStyle = color("--ink");
  c.lineWidth = 3;
  c.strokeRect(box.left, box.top, box.width, box.height);

  font(400, 25);
  const columns = [64, 330, 640];
  BANDS.forEach((b, i) => {
    const lx = columns[i % 3];
    const ly = 1186 + Math.floor(i / 3) * 44;
    c.fillStyle = color(`--band-${i}`);
    c.fillRect(lx, ly - 21, 26, 26);
    c.fillStyle = color("--ink-2");
    c.fillText(b.label, lx + 38, ly);
  });
  c.fillStyle = color("--accent");
  c.fillRect(64, 1264, 26, 5);
  c.fillStyle = color("--ink-2");
  c.fillText("Best of the last 8 weeks", 102, 1274);
  font(600, 25);
  c.textAlign = "right";
  c.fillText("Contour for Hevy", 1016, 1274);
  c.textAlign = "left";

  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/png"));
  if (!blob) throw new Error("Could not draw the image");
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `contour-${lift.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lift"}.png`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
