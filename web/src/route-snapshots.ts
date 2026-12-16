import type { ItineraryView } from "./api";
import type { RouteVersion } from "./ai-route-version";

export const SNAPSHOT_LIMIT = 10;
const ITEM_LIMIT = 100;
export type RouteSnapshot = { id: string; savedAt: string; version: RouteVersion; itinerary: ItineraryView };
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

export function makeSnapshot(route: ItineraryView, version: RouteVersion, savedAt: string, existing: RouteSnapshot[]): RouteSnapshot | null {
  if (existing.length >= SNAPSHOT_LIMIT) return null;
  const itinerary = displayRoute(route);
  if (!validRoute(itinerary)) return null;
  let n = 0;
  while (existing.some(s => s.id === savedAt + ":" + n)) n++;
  return { id: savedAt + ":" + n, savedAt, version, itinerary };
}

export function readSnapshots(userId: number, storage: StorageAccess = () => localStorage): RouteSnapshot[] | null {
  try {
    const records = JSON.parse(storage().getItem(snapshotKey(userId)) ?? "[]");
    if (!Array.isArray(records) || records.length > SNAPSHOT_LIMIT ||
      !records.every((s: RouteSnapshot) => s && typeof s.id === "string" &&
        typeof s.savedAt === "string" && Number.isFinite(Date.parse(s.savedAt)) &&
        (s.version === "original" || s.version === "revised") && validRoute(s.itinerary)) ||
      new Set(records.map(s => s.id)).size !== records.length) return null;
    return records.map(s => ({ id: s.id, savedAt: s.savedAt, version: s.version, itinerary: displayRoute(s.itinerary) }));
  } catch { return null; }
}

export function writeSnapshots(userId: number, records: RouteSnapshot[], storage: StorageAccess = () => localStorage): boolean {
  try { storage().setItem(snapshotKey(userId), JSON.stringify(records)); return true; }
  catch { return false; }
}
