import type { SetRecord, Unit } from "./types";

const LB = 2.2046226218;

export function toUnit(kg: number, unit: Unit): number {
  return unit === "kg" ? Math.round(kg * 4) / 4 : Math.round(kg * LB * 2) / 2;
}

export const weight = (kg: number, unit: Unit) => `${toUnit(kg, unit)} ${unit}`;

/**
 * Hevy stores kilograms. Rather than ask for permission to read the profile just to learn the
 * unit, look at which plates the logged weights land on.
 */
export function guessUnit(sets: SetRecord[]): Unit {
  let kg = 0;
  let lb = 0;
  for (const s of sets) {
    const off = (x: number) => Math.abs(x / 2.5 - Math.round(x / 2.5)) * 2.5;
    const kgOff = off(s.kg);
    const lbOff = off(s.kg * LB);
    if (kgOff < 0.06 && lbOff > 0.12) kg++;
    else if (lbOff < 0.12 && kgOff > 0.06) lb++;
  }
  return lb > kg ? "lb" : "kg";
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function formatDay(day: number, withYear = true): string {
  const d = new Date(day * 864e5);
  const text = `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
  return withYear ? `${text} ${d.getUTCFullYear()}` : text;
}

export function formatMonth(day: number): string {
  const d = new Date(day * 864e5);
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/** Calendar day in the viewer's own time zone. */
export function localDay(iso: string | number): number {
  const d = new Date(iso);
  return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5);
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
