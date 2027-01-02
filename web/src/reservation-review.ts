import type { ItineraryItemView, ItineraryView } from "./api";
import type { ManualVisit, ManualProjection } from "./route-utils";
import type { ChecklistScope } from "./trip-checklist";
import { orderedReservations, type Reservation } from "./trip-reservations";

/** UTC calendar arithmetic: works across months/years without local time-zone shifts. */
export function reviewDates(scope: ChecklistScope): string[] {
  const start = Date.parse(scope.start + "T00:00:00Z");
  const count = (Date.parse(scope.end + "T00:00:00Z") - start) / 86400000 + 1;
  if (!Number.isInteger(count) || count < 1 || count > 7) return [];
  return Array.from({ length: count }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10));
}

/** Only use an explicitly applied, current-scope manual timeline. A recomputed
 * local preview is used solely to detect stale display, never as review input. */
export function currentReviewItinerary(
  scope: ChecklistScope | null,
  appliedScopeKey: string | null,
  displayed: ItineraryView | null,
  current: ItineraryView | null,
): ItineraryView | null {
  if (!scope || appliedScopeKey !== scope.key || !displayed || !current) return null;
  const days = reviewDates(scope).length;
  if (!days || displayed.days !== days || current.days !== days || !displayed.items.length ||
      displayed.items.length !== current.items.length) return null;
  if (!displayed.items.every((item, i) => {
    const other = current.items[i];
    return item.day === other.day && item.start === other.start && item.end === other.end &&
      item.poi === other.poi && item.city === other.city && item.is_backup === other.is_backup;
  })) return null;
  return displayed;
}

/** Require the exact explicitly applied draft, including private stop IDs. */
export function currentReservationProjection(
  applied: { key: string; projection: ManualProjection } | null, key: string, displayed: ItineraryView | null,
): ManualProjection | null {
  if (!applied || applied.key !== key || !displayed ||
    JSON.stringify(displayed) !== JSON.stringify(applied.projection.itinerary)) return null;
  return applied.projection;
}

function minutes(value: string): number | null {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  return Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
}

type Visit = { item: ItineraryItemView; start: number; end: number };

export function reviewLinkedReservation(reservation: Reservation, day: number, projection?: readonly ManualVisit[] | null) {
  const place = reservation.place;
  if (!place) return null;
  if (!projection) return { kind: "unavailable" as const };
  const byId = projection.filter(v => v.id === place.id);
  if (byId.length > 1) return { kind: "unavailable" as const };
  const target = byId[0];
  if (!target || target.name !== place.name || target.city !== place.city)
    return { kind: "removed" as const };
  const item = target.item;
  if (item.day !== day) return { kind: "moved" as const, day: item.day };
  const at = minutes(reservation.time), start = minutes(item.start), end = minutes(item.end);
  if (at === null) return { kind: "untimed" as const };
  if (item.is_backup || start === null || end === null || start >= end)
    return { kind: "invalid" as const };
  return { kind: start <= at && at < end ? "inside" as const : "outside" as const, item };
}

export function reviewReservationsForDay(
  scope: ChecklistScope, itinerary: ItineraryView, date: string, entries: readonly Reservation[],
  projection?: readonly ManualVisit[] | null,
) {
  const day = reviewDates(scope).indexOf(date) + 1;
  if (!day || itinerary.days !== reviewDates(scope).length) return null;
  const selected = itinerary.items.filter(item => item.day === day);
  const visits: Visit[] = [];
  const invalid: ItineraryItemView[] = [];
  for (const item of selected) {
    if (item.is_backup) continue;
    const start = minutes(item.start), end = minutes(item.end);
    if (start === null || end === null || start >= end) invalid.push(item);
    else visits.push({ item, start, end });
  }
  visits.sort((a, b) => a.start - b.start || a.end - b.end);
  const booked = orderedReservations(entries.filter(item => item.date === date && item.state === "booked"));
  return {
    day, visits, invalid, backups: selected.filter(item => item.is_backup).length,
    rows: booked.map(reservation => {
      const at = minutes(reservation.time);
      // Half-open [start, end) intervals: end boundary is not within the visit.
      const hits = at === null ? [] : visits.filter(visit => visit.start <= at && at < visit.end);
      return { reservation, timed: at !== null, hits, linked: reviewLinkedReservation(reservation, day, projection) };
    }),
  };
}
