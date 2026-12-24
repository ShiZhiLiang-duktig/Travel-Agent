import type { ItineraryView } from "./api";
import type { RouteVersion } from "./ai-route-version";

export const SNAPSHOT_LIMIT = 10;
const ITEM_LIMIT = 100;
export type SnapshotVersion = RouteVersion | "manual" | "shared";
type TripDates = { start: string; end: string };
export type RouteSnapshot = { id: string; savedAt: string; version: SnapshotVersion; itinerary: ItineraryView; dates?: TripDates; visited?: number[]; shareSlug?: string };

function isDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00Z");
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

function validDates(dates?: TripDates): dates is TripDates {
  return !!dates && isDate(dates.start) && isDate(dates.end) && dates.start <= dates.end;
}
type StorageAccess = () => Pick<Storage, "getItem" | "setItem">;
export const snapshotKey = (userId: number) => "tw_route_snapshots_v1:" + userId;

function displayRoute(route: ItineraryView): ItineraryView {
  return {
    label: route.label, days: route.days, total_cost: route.total_cost,
    items: route.items.filter(i => !i.is_backup).map(i => ({
      day: i.day, start: i.start, end: i.end, poi: i.poi, city: i.city, walking_min: i.walking_min,
      stairs: i.stairs, indoor: i.indoor, cost: i.cost, is_backup: false, source: "",
    })),
  };
}

function validRoute(route: ItineraryView): boolean {
  return !!route && typeof route.label === "string" && Number.isInteger(route.days) && route.days > 0 &&
    route.days <= 60 && Number.isFinite(route.total_cost) && Array.isArray(route.items) &&
    route.items.length > 0 && route.items.length <= ITEM_LIMIT && route.items.every(i => !!i &&
      Number.isInteger(i.day) && i.day >= 1 && i.day <= route.days &&
      [i.start, i.end, i.poi, i.city, i.indoor].every(v => typeof v === "string") &&
      [i.walking_min, i.stairs, i.cost].every(Number.isFinite));
}

export function makeSnapshot(route: ItineraryView, version: SnapshotVersion, savedAt: string, existing: RouteSnapshot[], dates?: TripDates): RouteSnapshot | null {
  if (existing.length >= SNAPSHOT_LIMIT) return null;
  const itinerary = displayRoute(route);
  if (!validRoute(itinerary)) return null;
  let n = 0;
  while (existing.some(s => s.id === savedAt + ":" + n)) n++;
  return {
    id: savedAt + ":" + n, savedAt, version, itinerary,
    ...(version === "manual" && validDates(dates) ? { dates: { start: dates.start, end: dates.end } } : {}),
  };
}

/** A sharing URL identifies an immutable public copy; never fetch an arbitrary URL. */
export function parseShareLink(input: string, origin: string): string | null {
  try {
    const url = new URL(input.trim(), origin);
    if (!["http:", "https:"].includes(url.protocol) || url.origin !== origin || url.username || url.password) return null;
    return /^#\/s\/([A-Za-z0-9_-]{4,32})$/.exec(url.hash)?.[1] ?? null;
  } catch { return null; }
}

/** Shared copies must not be mislabeled as the user's own verified route. */
export function makeSharedSnapshot(payload: unknown, slug: string, savedAt: string, existing: RouteSnapshot[]): RouteSnapshot | null {
  if (!/^[A-Za-z0-9_-]{4,32}$/.test(slug) || existing.some(s => s.shareSlug === slug)) return null;
  const data = payload as { slug?: unknown; itinerary?: ItineraryView } | null;
  if (!data || data.slug !== slug || !data.itinerary || !validRoute(data.itinerary)) return null;
  const clock = /^(?:[01]?[0-9]|2[0-3]):[0-5][0-9]$/;
  if (data.itinerary.label.length > 256 || !data.itinerary.items.every(item =>
    item.poi.trim() && item.poi.length <= 256 && item.city.length <= 128 &&
    item.indoor.length <= 32 && clock.test(item.start) && clock.test(item.end)
  )) return null;
  const record = makeSnapshot(data.itinerary, "shared", savedAt, existing);
  return record ? { ...record, shareSlug: slug } : null;
}

/** Arrival marks use the immutable snapshot's stop positions, never place names. */
export function toggleSnapshotVisit(record: RouteSnapshot, stop: number): RouteSnapshot {
  if (!Number.isInteger(stop) || stop < 0 || stop >= record.itinerary.items.length ||
      record.itinerary.items[stop].is_backup) return record;
  const visited = record.visited ?? [];
  return { ...record, visited: visited.includes(stop)
    ? visited.filter(i => i !== stop) : [...visited, stop].sort((a, b) => a - b) };
}

function validVisits(record: RouteSnapshot): boolean {
  if (record.visited === undefined) return true;
  return Array.isArray(record.visited) && record.itinerary.items.every(i => !i.is_backup) &&
    record.visited.length <= record.itinerary.items.length &&
    new Set(record.visited).size === record.visited.length &&
    record.visited.every(i => Number.isInteger(i) && i >= 0 && i < record.itinerary.items.length);
}

export function readSnapshots(userId: number, storage: StorageAccess = () => localStorage): RouteSnapshot[] | null {
  try {
    const records = JSON.parse(storage().getItem(snapshotKey(userId)) ?? "[]");
    if (!Array.isArray(records) || records.length > SNAPSHOT_LIMIT ||
      !records.every((s: RouteSnapshot) => s && typeof s.id === "string" &&
        typeof s.savedAt === "string" && Number.isFinite(Date.parse(s.savedAt)) &&
        (s.version === "original" || s.version === "revised" || s.version === "manual" || s.version === "shared") && validRoute(s.itinerary) && validVisits(s) &&
        (s.dates === undefined || (s.version === "manual" && validDates(s.dates))) &&
        (s.version === "shared" ? typeof s.shareSlug === "string" && /^[A-Za-z0-9_-]{4,32}$/.test(s.shareSlug) : s.shareSlug === undefined)) ||
      new Set(records.map(s => s.id)).size !== records.length) return null;
    return records.map(s => ({
      id: s.id, savedAt: s.savedAt, version: s.version, itinerary: displayRoute(s.itinerary),
      ...(s.dates ? { dates: { start: s.dates.start, end: s.dates.end } } : {}),
      ...(s.visited ? { visited: [...s.visited] } : {}),
      ...(s.shareSlug ? { shareSlug: s.shareSlug } : {}),
    }));
  } catch { return null; }
}

export function writeSnapshots(userId: number, records: RouteSnapshot[], storage: StorageAccess = () => localStorage): boolean {
  try { storage().setItem(snapshotKey(userId), JSON.stringify(records)); return true; }
  catch { return false; }
}
