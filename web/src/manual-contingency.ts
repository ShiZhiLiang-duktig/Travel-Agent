import type { ManualStop, PoiSnapshot } from "./api";
import { checkManualEffort, effortDates } from "./manual-effort";
import type { ChecklistScope } from "./trip-checklist";

type Place = { id: string; name: string; city: string; category: string };
export type Contingency = { original: Place; alternative: Place };
type Access = () => Pick<Storage, "getItem" | "setItem">;
export const CONTINGENCY_LIMIT = 50;
export const contingencyKey = (scope: ChecklistScope) => "tw_manual_contingency_v1:" + scope.key;

function validPlace(place: unknown): place is Place {
  if (!place || typeof place !== "object") return false;
  const p = place as Place;
  return [p.id,p.name,p.city,p.category].every(s => typeof s === "string" && !!s.trim() && s.length <= 256)
    && !p.id.startsWith("online-");
}
function exact(a: unknown, b: Place) {
  return validPlace(a) && a.id === b.id && a.name === b.name && a.city === b.city && a.category === b.category;
}
function identify(p: Place): Place {
  return {id:p.id,name:p.name,city:p.city,category:p.category};
}
function validList(value: unknown, scope: ChecklistScope): value is Contingency[] {
  if (!Array.isArray(value) || value.length > CONTINGENCY_LIMIT) return false;
  const ids = new Set<string>();
  return value.every(p => {
    if (!p || !validPlace(p.original) || !validPlace(p.alternative) || p.original.id === p.alternative.id ||
      p.original.city !== p.alternative.city || p.original.category !== p.alternative.category ||
      !scope.cities.includes(p.original.city) || ids.has(p.original.id)) return false;
    ids.add(p.original.id); return true;
  });
}
export function readContingencies(scope: ChecklistScope, storage: Access = () => localStorage): Contingency[] | null {
  try {
    const value = JSON.parse(storage().getItem(contingencyKey(scope)) ?? "[]");
    return validList(value, scope) ? value.map(p=>({original:identify(p.original),alternative:identify(p.alternative)})) : null;
  } catch { return null; }
}
export function sameContingencies(a: readonly Contingency[], b: Contingency[] | null) {
  return b !== null && JSON.stringify(a) === JSON.stringify(b);
}
export function saveContingencies(scope: ChecklistScope, before: Contingency[], next: Contingency[], storage: Access = () => localStorage) {
  if (!sameContingencies(before,readContingencies(scope,storage))) return "changed";
  if (!validList(next,scope)) return "invalid";
  try { storage().setItem(contingencyKey(scope),JSON.stringify(next.map(p=>({original:identify(p.original),alternative:identify(p.alternative)})))); return "saved"; }
  catch { return "failed"; }
}
export function validContingencyRoute(scope: ChecklistScope, route: readonly ManualStop[]) {
  const dates = effortDates(scope.start,scope.end), ids = new Set<string>(), positions = new Set<string>();
  return !!dates.length && !!route.length && route.every(stop=>{
    if (!stop || typeof stop.id !== "string" || !stop.id.trim() || ids.has(stop.id) ||
        !Number.isInteger(stop.day) || stop.day < 1 || stop.day > dates.length ||
        !Number.isSafeInteger(stop.order) || stop.order < 0 || positions.has(stop.day+":"+stop.order)) return false;
    ids.add(stop.id); positions.add(stop.day+":"+stop.order); return true;
  });
}
function catalogPlace(catalog: readonly PoiSnapshot[], id: string) {
  const matches = catalog.filter(p=>p?.id===id);
  return matches.length===1 && validPlace(matches[0]) ? matches[0] : null;
}
function saneCoordinates(p: PoiSnapshot) {
  return typeof p.lat === "number" && Number.isFinite(p.lat) && Math.abs(p.lat)<=90 &&
    typeof p.lng === "number" && Number.isFinite(p.lng) && Math.abs(p.lng)<=180;
}
export function alternatives(scope: ChecklistScope, route: readonly ManualStop[], catalog: readonly PoiSnapshot[], originalId: string) {
  if (!validContingencyRoute(scope,route)) return [];
  const original=route.find(p=>p.id===originalId), canonical=catalogPlace(catalog,originalId);
  if (!canonical || !exact(original,canonical) || !scope.cities.includes(canonical.city)) return [];
  const used=new Set(route.map(p=>p.id));
  return catalog.filter(p=>validPlace(p) && !used.has(p.id) && p.city===canonical.city && p.category===canonical.category &&
    catalogPlace(catalog,p.id)===p && saneCoordinates(p));
}
export function chooseContingency(scope: ChecklistScope, route: readonly ManualStop[], catalog: readonly PoiSnapshot[], originalId: string, alternativeId: string): Contingency | null {
  const alternate = alternatives(scope,route,catalog,originalId).find(p=>p.id===alternativeId);
  const original=catalogPlace(catalog,originalId);
  return alternate && original ? {original:identify(original),alternative:identify(alternate)} : null;
}
function knownInteger(value: unknown, max: number) {
  return typeof value==="number" && Number.isSafeInteger(value) && value>0 && value<=max ? value : undefined;
}
function knownCost(value: unknown) {
  return typeof value==="number" && Number.isFinite(value) && value>=0 && value<=1000000 ? value : undefined;
}
export function previewContingency(scope: ChecklistScope, route: ManualStop[], catalog: PoiSnapshot[], plan: Contingency) {
  const current=chooseContingency(scope,route,catalog,plan.original.id,plan.alternative.id);
  if (!current || !exact(current.original,plan.original) || !exact(current.alternative,plan.alternative)) return null;
  const old=route.find(p=>p.id===plan.original.id)!;
  const poi=catalogPlace(catalog,plan.alternative.id)!;
  // Preserve day/order only, never accidentally carry the old stop's estimates into the replacement.
  const next: ManualStop={...identify(poi),day:old.day,order:old.order,lat:poi.lat,lng:poi.lng,
    indoor:typeof poi.indoor==="string"?poi.indoor:undefined,
    walking_minutes:knownInteger(poi.walking_minutes,1440),stairs:knownInteger(poi.stairs,100000),
    visit_minutes:knownInteger(poi.visit_minutes,1440),cost:knownCost(poi.price_per_person)};
  const candidate=route.map(p=>p.id===old.id?next:p);
  const dates=effortDates(scope.start,scope.end), day=old.day, limits={walking:1440,stairs:100000};
  const before=checkManualEffort(route,dates,limits).days[day-1];
  const after=checkManualEffort(candidate,dates,limits).days[day-1];
  return {candidate,day,date:dates[day-1],old,next,before,after,
    oldVisit:knownInteger(old.visit_minutes,1440),newVisit:next.visit_minutes,
    oldCost:(typeof old.cost === "number" && old.cost > 0 ? knownCost(old.cost) : undefined) ?? knownCost(catalogPlace(catalog,old.id)?.price_per_person),newCost:next.cost};
}
export function contingencyContext(scope: ChecklistScope | null, route: readonly ManualStop[], source:string) {
  return JSON.stringify([scope?.key,source,route]);
}
