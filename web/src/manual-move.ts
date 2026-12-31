import type { ItineraryView, ManualStop, PoiSnapshot } from "./api";
import { checkManualEffort, effortDates, type EffortLimits } from "./manual-effort";
import { reviewReservationsForDay } from "./reservation-review";
import { buildManualItinerary } from "./route-utils";
import type { ChecklistScope } from "./trip-checklist";
import type { Reservation } from "./trip-reservations";

/** Imported drafts with ambiguous IDs or invalid day assignments must be fixed first. */
export function movableRoute(stops: readonly ManualStop[], days: number) {
  const ids = new Set<string>();
  return days >= 2 && days <= 7 && stops.length > 0 && stops.every(stop => {
    if (!stop || typeof stop.id !== "string" || !stop.id || ids.has(stop.id) ||
      !Number.isInteger(stop.day) || stop.day < 1 || stop.day > days ||
      !Number.isSafeInteger(stop.order) || stop.order < 0) return false;
    ids.add(stop.id);
    return true;
  });
}

export function manualMoveKey(scope: ChecklistScope | null, source: string, stops: readonly ManualStop[],
  city: string, travelers: number, itinerary: ItineraryView | null) {
  return JSON.stringify([scope?.key, source, stops, city, travelers, itinerary]);
}

export function moveStopToDay(stops: readonly ManualStop[], days: number, id: string, to: number): ManualStop[] | null {
  if (!movableRoute(stops, days) || !Number.isInteger(to) || to < 1 || to > days) return null;
  const stop = stops.find(s => s.id === id);
  if (!stop || stop.day === to) return null;
  // Leave all other stop fields and relative ordering unchanged.
  const max = stops.reduce((largest,s)=>Math.max(largest,s.order),0);
  const rest = stops.filter(s=>s.id!==id);
  if (max < Number.MAX_SAFE_INTEGER) return [...rest,{...stop,day:to,order:max+1}];
  // Extremely old/corrupt near-limit orders: compact stable ranks, preserving
  // each day's prior relative order and the original draft array order.
  const ranks = new Map(rest.slice().sort((a,b)=>a.order-b.order).map((s,i)=>[s.id,i]));
  return [...rest.map(s=>({...s,order:ranks.get(s.id)!})),{...stop,day:to,order:rest.length}];
}

export function movePreview(scope: ChecklistScope, stops: ManualStop[], id: string, to: number,
  limits: EffortLimits, entries: Reservation[], applied: ItineraryView, city: string,
  options: { travelers: number; pois: PoiSnapshot[] }) {
  const dates = effortDates(scope.start, scope.end);
  const candidate = moveStopToDay(stops, dates.length, id, to);
  if (!candidate || applied.days !== dates.length) return null;
  const from = stops.find(s=>s.id===id)!.day;
  const next = buildManualItinerary(candidate, city, dates.length, options);
  const before = checkManualEffort(stops, dates, limits), after = checkManualEffort(candidate, dates, limits);
  const affected = [from,to].sort((a,b)=>a-b).map(day=>{
    const date = dates[day-1];
    const oldReview = reviewReservationsForDay(scope,applied,date,entries)!;
    const newReview = reviewReservationsForDay(scope,next,date,entries)!;
    return { day,date,before:before.days[day-1],after:after.days[day-1],oldReview,newReview,
      bookings:oldReview.rows.map((old,index)=>{
        const current = newReview.rows[index];
        const matches = (row:typeof old)=>row.hits.map(({item})=>[item.poi,item.city,item.start,item.end]);
        return {old,current,changed:JSON.stringify(matches(old))!==JSON.stringify(matches(current))};
      }),
    };
  });
  return {candidate,affected};
}
export function sameMoveBookings(before:readonly Reservation[],current:Reservation[]|null) {
  return current!==null && JSON.stringify(before)===JSON.stringify(current);
}
