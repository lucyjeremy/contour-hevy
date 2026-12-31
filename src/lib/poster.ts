import type { Finding } from "./finding";
import { BANDS } from "./frontier";
import { areaPath, edgeLabels, linePath, scaleX, scaleY, weightTicks, type Frame, type MapModel } from "./geometry";
import type { Lift, Unit } from "./types";
import { formatDay, weight } from "./units";

type Poster = { lift: Lift; model: MapModel; frame: Frame; finding: Finding; asOf: number; unit: Unit; sample: boolean };

const W = 1080;
const H = 1350;
const EDGE = 64;

/** Draws the finding and its map as an image in the browser. Nothing is uploaded. */
export async function savePoster({ lift, model, frame, finding, asOf, unit, sample }: Poster) {
  await Promise.all(["800 60px", "400 26px", "700 26px"].map((f) => document.fonts.load(`${f} "Overpass Variable"`)));
  const css = getComputedStyle(document.documentElement);
  const color = (name: string) => css.getPropertyValue(name).trim();
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext("2d")!;
  const font = (heavy: number, size: number) => (c.font = `${heavy} ${size}px "Overpass Variable", sans-serif`);
  const text = (value: string, x: number, y: number, fill = "--ink-2", align: CanvasTextAlign = "left") => {
    c.fillStyle = color(fill);
    c.textAlign = align;
    c.fillText(value, x, y);
  };
  c.fillStyle = color("--paper");
  c.fillRect(0, 0, W, H);

  const room = W - 2 * EDGE;
  font(700, 34);
  const suffix = sample ? " (sample data)" : "";
  let title = lift.title;
  while (c.measureText(title + suffix).width > room) title = `${title.replace(/…$/, "").slice(0, -1)}…`;
  text(title + suffix, EDGE, 98);

  let size = 62;
  let lines: string[];
  do {
    font(800, size);
    lines = finding.headline.flatMap((sentence) => {
      const wrapped = [""];
      for (const word of sentence.split(" ")) {
        const next = `${wrapped[wrapped.length - 1]} ${word}`.trim();
        if (c.measureText(next).width > room) wrapped.push(word);
        else wrapped[wrapped.length - 1] = next;
      }
      return wrapped;
    });
  } while (lines.length > finding.headline.length && (size -= 4) > 36);
  lines.forEach((line, i) => text(line, EDGE, 98 + size * 1.25 + i * size * 1.1, "--ink"));

  const { range } = model;
  const top = 98 + size * 1.25 + lines.length * size * 1.1 + 14;
  const box = { left: 134, top, width: W - EDGE - 134, height: 1000 - top };
  const x = scaleX(range, box);
  const y = scaleY(frame, box);
  const bottom = box.top + box.height;
  const rule = (at: number, name: string, width: number) => {
    c.strokeStyle = color(name);
    c.lineWidth = width;
    c.beginPath();
    c.moveTo(box.left, at);
    c.lineTo(box.left + box.width, at);
    c.stroke();
  };
  font(400, 26);
  text(unit, box.left - 14, box.top - 8, "--ink-2", "right");
  for (const t of weightTicks(frame, unit, 5)) {
    rule(y(t.kg), "--rule", 2);
    text(t.label, box.left - 14, y(t.kg) + 9, "--ink-2", "right");
  }
  model.bands.forEach((line, i) => {
    const path = new Path2D(areaPath(line, range, frame, box));
    c.fillStyle = color(`--band-${i}`);
    c.fill(path);
    c.strokeStyle = color("--contour");
    c.lineWidth = 2;
    c.stroke(path);
  });
  c.lineJoin = "round";
  c.strokeStyle = color("--ink");
  c.lineWidth = 4;
  c.stroke(new Path2D(linePath(model.record, range, frame, box)));
  c.lineWidth = 3;
  c.setLineDash([10, 9]);
  c.stroke(new Path2D(linePath(model.form, range, frame, box)));
  c.setLineDash([]);
  rule(bottom, "--ink", 3);
  text("reps", box.left - 14, bottom + 40, "--ink-2", "right");
  for (let r = range.from; r <= range.to; r++)
    text(r === range.to && range.open ? `${r}+` : String(r), x(r), bottom + 40, "--ink-2", "center");

  const barsAt = bottom + 104;
  const tallest = Math.max(1, ...model.recent.slice(range.from - 1));
  text("sets", box.left - 14, barsAt, "--ink-2", "right");
  rule(barsAt, "--rule", 2);
  model.recent.forEach((n, i) => {
    if (!n || i + 1 < range.from) return;
    const w = Math.min(36, (box.width / (range.to - range.from + 1)) * 0.62);
    const h = Math.max(5, (n / tallest) * 48);
    c.fillStyle = color("--ink-2");
    c.globalAlpha = 0.6;
    c.beginPath();
    c.roundRect(x(i + 1) - w / 2, barsAt - h, w, h, [Math.min(6, h), Math.min(6, h), 0, 0]);
    c.fill();
    c.globalAlpha = 1;
  });

  font(700, 28);
  for (const l of edgeLabels(model, frame, box, finding.focus, finding.quiet, 14.5, {
    record: (s) => `${weight(s.kg, unit)} × ${s.reps}, ${formatDay(s.day, asOf - s.day > 300)}`,
    since: (d) => `since ${formatDay(d, asOf - d > 300)}`,
  })) {
    c.fillStyle = c.strokeStyle = color("--ink");
    c.lineWidth = 2;
    c.beginPath();
    c.arc(l.dot.x, l.dot.y, 7, 0, 2 * Math.PI);
    c.fill();
    if (l.leader) {
      c.beginPath();
      c.moveTo(l.dot.x, l.y + 8);
      c.lineTo(l.dot.x, l.dot.y);
      c.stroke();
    }
    c.strokeStyle = color("--paper");
    c.lineWidth = 8;
    c.textAlign = "left";
    c.strokeText(l.text, l.x, l.y);
    text(l.text, l.x, l.y, "--ink");
  }

  font(400, 24);
  const step = room / BANDS.length;
  BANDS.forEach((b, i) => {
    c.fillStyle = color(`--band-${i}`);
    c.fillRect(EDGE + i * step, 1172, step, 20);
    text(b.label, EDGE + i * step, 1220);
  });
  text("Colour: when each record was set. Bars: sets in the last 8 weeks.", EDGE, 1264);
  const lower = model.form.some((h, i) => i + 1 >= range.from && h && h.kg < (model.record[i]?.kg ?? 0));
  text(`${lower ? "Dashed: best of the last 8 weeks. " : ""}As of ${formatDay(asOf)}.`, EDGE, 1300);
  font(700, 24);
  text("Contour for Hevy", W - EDGE, 1300, "--ink", "right");

  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/png"));
  if (!blob) throw new Error("Could not draw the image");
  const name = `contour-${lift.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "lift"}.png`;
  const file = new File([blob], name, { type: "image/png" });
  if (matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] })) {
    // Closing the share sheet rejects too, and needs no message.
    await navigator.share({ files: [file] }).catch(() => {});
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}
