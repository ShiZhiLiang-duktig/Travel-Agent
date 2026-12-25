import type { ManualStop, PoiSnapshot } from "./api";

/** Only current local-catalog results from the selected city may supply draft POI data. */
function usablePoi(poi: PoiSnapshot, cities: readonly string[]): boolean {
  return !!poi && typeof poi.id === "string" && !!poi.id.trim() && typeof poi.name === "string" &&
    !!poi.name.trim() && typeof poi.city === "string" && cities.includes(poi.city) &&
    Number.isFinite(poi.lat) && Math.abs(poi.lat) <= 90 && Number.isFinite(poi.lng) && Math.abs(poi.lng) <= 180;
}

export function sharedStopCandidates(name: string, city: string, results: PoiSnapshot[]): PoiSnapshot[] {
  const seen = new Set<string>();
  return results.filter(poi => {
    if (!usablePoi(poi, [city]) || poi.name.trim() !== name.trim() || seen.has(poi.id)) return false;
    seen.add(poi.id);
    return true;
  });
}

function nonnegative(value: unknown): number | undefined {
  const number = typeof value === "number" || (typeof value === "string" && value.trim()) ? Number(value) : NaN;
  return Number.isFinite(number) && number >= 0 ? number : undefined;
}

/** Build an append-only preview from confirmed catalog choices, never from shared itinerary fields. */
export function previewSharedStops(draft: ManualStop[], choices: PoiSnapshot[], day: number, days: number, cities: readonly string[]) {
  const additions: ManualStop[] = [];
  let duplicates = 0;
  let invalid = 0;
  const seen = new Set(draft.map(stop => stop.id));
  let order = draft.reduce((max, stop) => Number.isFinite(stop.order) ? Math.max(max, stop.order) : max, -1) + 1;
  for (const poi of choices) {
    if (!Number.isInteger(day) || day < 1 || day > days || !usablePoi(poi, cities)) { invalid++; continue; }
    if (seen.has(poi.id)) { duplicates++; continue; }
    seen.add(poi.id);
    additions.push({
      id: poi.id, name: poi.name, city: poi.city, lat: poi.lat, lng: poi.lng, day, order: order++,
      category: typeof poi.category === "string" ? poi.category : undefined,
      indoor: typeof poi.indoor === "string" ? poi.indoor : undefined,
      walking_minutes: nonnegative(poi.walking_minutes), stairs: nonnegative(poi.stairs),
      cost: nonnegative(poi.price_per_person), visit_minutes: nonnegative(poi.visit_minutes),
    });
  }
  return { additions, duplicates, invalid };
}
