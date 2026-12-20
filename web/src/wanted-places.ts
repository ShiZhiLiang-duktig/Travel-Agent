import type { PoiSnapshot } from "./api";

export const WANTED_LIMIT = 30;
const key = (userId: number) => "tw_wanted_places_v1:" + userId;
type GetStorage = () => Pick<Storage, "getItem" | "setItem">;

export function wantedPlace(p: PoiSnapshot): PoiSnapshot | null {
  if (!p || typeof p.id !== "string" || !p.id || typeof p.name !== "string" || !p.name.trim() ||
    typeof p.city !== "string" || !p.city.trim() || typeof p.category !== "string" ||
    !Number.isFinite(p.lat) || Math.abs(p.lat) > 90 || !Number.isFinite(p.lng) || Math.abs(p.lng) > 180) return null;
  return { id:p.id, name:p.name, city:p.city, category:p.category, lat:p.lat, lng:p.lng,
    ...(typeof p.indoor === "string" ? {indoor:p.indoor} : {}),
    ...Object.fromEntries(["walking_minutes", "stairs", "price_per_person", "visit_minutes"]
      .filter(field => Number.isFinite(p[field]) && p[field] >= 0).map(field => [field,p[field]])) };
}

export function readWantedPlaces(userId: number, storage: GetStorage = () => localStorage): PoiSnapshot[] | null {
  try {
    const raw: unknown = JSON.parse(storage().getItem(key(userId)) ?? "[]");
    if (!Array.isArray(raw) || raw.length > WANTED_LIMIT) return null;
    const places = raw.map(wantedPlace);
    return places.every((p): p is PoiSnapshot => p !== null) &&
      new Set(places.map(p => p.id)).size === places.length ? places : null;
  } catch { return null; }
}

export function writeWantedPlaces(userId: number, places: PoiSnapshot[], storage: GetStorage = () => localStorage) {
  try { storage().setItem(key(userId), JSON.stringify(places)); return true; }
  catch { return false; }
}
