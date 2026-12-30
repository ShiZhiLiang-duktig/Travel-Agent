import type { ManualStop } from "./api";

export const MAX_DAILY_WALKING = 1440;
export const MAX_DAILY_STAIRS = 100000;
export type EffortLimits = { walking: number; stairs: number };
type UnknownReason = "online" | "zero" | "missing";
type Estimate = { value: number; reason?: never } | { value: null; reason: UnknownReason };
type Contribution = { stop: ManualStop; walking: Estimate; stairs: Estimate };

/** Validate a dated trip and generate local calendar labels with UTC arithmetic. */
export function effortDates(start: string, end: string): string[] {
  if (![start, end].every(date => /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date + "T00:00:00Z")) &&
    new Date(date + "T00:00:00Z").toISOString().slice(0, 10) === date)) return [];
  const first = Date.parse(start + "T00:00:00Z");
  const count = (Date.parse(end + "T00:00:00Z") - first) / 86400000 + 1;
  if (!Number.isInteger(count) || count < 1 || count > 7) return [];
  return Array.from({ length: count }, (_, i) => new Date(first + i * 86400000).toISOString().slice(0, 10));
}

function parseLimit(input: string, max: number): number | null {
  const trimmed = input.trim();
  if (!/^\d{1,6}$/.test(trimmed)) return null;
  const value = Number(trimmed);
  return Number.isSafeInteger(value) && value <= max ? value : null;
}

export function effortLimits(walking: string, stairs: string): EffortLimits | null {
  const walk = parseLimit(walking, MAX_DAILY_WALKING), steps = parseLimit(stairs, MAX_DAILY_STAIRS);
  return walk === null || steps === null ? null : { walking: walk, stairs: steps };
}

/** The displayed manual itinerary substitutes 15 minutes / 0 stairs for missing
 * fields, online POIs use those placeholder values, and the local POI model can
 * default absent stairs to zero. Use only raw draft estimates, never substitute
 * those defaults or turn zero into a confirmed accessible route. */
function estimate(stop: ManualStop, value: unknown, max: number): Estimate {
  if (typeof stop.id !== "string" || stop.id.startsWith("online-")) return { value: null, reason: "online" };
  if (value === 0) return { value: null, reason: "zero" };
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1 || value > max) {
    return { value: null, reason: "missing" };
  }
  return { value };
}

function subtotal(contributions: Contribution[], metric: "walking" | "stairs", limit: number) {
  const values = contributions.map(row => row[metric].value).filter((value): value is number => value !== null);
  const total = values.reduce((sum, value) => sum + value, 0);
  const unknown = contributions.length - values.length;
  return { total, known: values.length, unknown, limit,
    state: !contributions.length ? "empty" as const : total > limit ? "over" as const :
      unknown ? "unknown" as const : "within-estimate" as const };
}

/** Check only the user-selected stops assigned to a valid trip day. Keep any
 * unassigned/out-of-range stops visible rather than silently count them as zero. */
export function checkManualEffort(stops: readonly ManualStop[], dates: readonly string[], limits: EffortLimits) {
  const unassigned = stops.filter(stop => !Number.isInteger(stop.day) || stop.day < 1 || stop.day > dates.length);
  const days = dates.map((date, index) => {
    const day = index + 1;
    const contributions = stops.filter(stop => stop.day === day).slice()
      .sort((a, b) => a.order - b.order)
      .map(stop => ({
        stop,
        walking: estimate(stop, stop.walking_minutes, MAX_DAILY_WALKING),
        stairs: estimate(stop, stop.stairs, MAX_DAILY_STAIRS),
      }));
    return { day, date, contributions,
      walking: subtotal(contributions, "walking", limits.walking), stairs: subtotal(contributions, "stairs", limits.stairs) };
  });
  return { days, unassigned };
}

/** A previous run cannot be presented as current after the route, dates or
 * entered intention changed, even if day count remains the same. */
export function effortFingerprint(stops: readonly ManualStop[], start: string, end: string, walking: string, stairs: string) {
  return JSON.stringify([start, end, walking, stairs,
    stops.map(stop => [stop.id, stop.name, stop.city, stop.day, stop.order, stop.walking_minutes, stop.stairs])]);
}
