import type { ManualStop } from "./api";
import type { ChecklistScope } from "./trip-checklist";

export const RESERVATION_LIMIT = 80;
export const RESERVATION_TITLE_LIMIT = 80;
export const reservationStates = ["pending", "booked", "cancelled"] as const;
export type ReservationState = typeof reservationStates[number];
export const reservationLabels: Record<ReservationState, string> = {
  pending: "待预约", booked: "已预约", cancelled: "已取消",
};
export type ReservationPlace = { id: string; name: string; city: string };
export type ReservationChoice = ReservationPlace & { day: number; order: number };
export type ReservationDraft = { title: string; date: string; time: string; state: ReservationState; place?: ReservationPlace };

export function validReservationPlace(value: unknown, scope: ChecklistScope): value is ReservationPlace {
  if (!value || typeof value !== "object") return false;
  const p = value as ReservationPlace;
  return [p.id, p.name, p.city].every(s => typeof s === "string" && !!s.trim() && s.length <= 256)
    && !p.id.startsWith("online-") && scope.cities.includes(p.city);
}

export function sameReservationPlace(a: ReservationPlace | undefined, b: ReservationPlace | undefined) {
  return (!a && !b) || (!!a && !!b && a.id === b.id && a.name === b.name && a.city === b.city);
}

/** Reject ambiguous draft identity; choices are only current exact local stops. */
export function reservationChoices(scope: ChecklistScope, source: string, stops: readonly ManualStop[]): ReservationChoice[] {
  const days = (Date.parse(scope.end + "T00:00:00Z") - Date.parse(scope.start + "T00:00:00Z")) / 86400000 + 1;
  if (source !== "local" || !Number.isInteger(days) || days < 1 || days > 7) return [];
  const ids = new Set<string>(), positions = new Set<string>(), result: ReservationChoice[] = [];
  for (const stop of stops) {
    if (!validReservationPlace(stop, scope) || ids.has(stop.id) ||
      !Number.isInteger(stop.day) || stop.day < 1 || stop.day > days ||
      !Number.isSafeInteger(stop.order) || stop.order < 0 || positions.has(stop.day + ":" + stop.order)) return [];
    ids.add(stop.id); positions.add(stop.day + ":" + stop.order);
    result.push({ id: stop.id, name: stop.name, city: stop.city!, day: stop.day, order: stop.order });
  }
  return result.sort((a,b) => a.day - b.day || a.order - b.order);
}

/** Existing missing association may be preserved or explicitly cleared, never silently reassigned. */
export function canSaveReservationPlace(place: ReservationPlace | undefined, previous: ReservationPlace | undefined,
  choices: readonly ReservationChoice[]) {
  return !place || sameReservationPlace(place, previous) || choices.some(p => sameReservationPlace(p, place));
}
export type Reservation = ReservationDraft & { id: number };
type Access = () => Pick<Storage, "getItem" | "setItem">;
export const reservationKey = (scope: ChecklistScope) => "tw_trip_reservations_v1:" + scope.key;

export function validReservation(draft: ReservationDraft, scope: ChecklistScope): boolean {
  if (typeof draft.title !== "string" || !draft.title.trim() || draft.title.length > RESERVATION_TITLE_LIMIT ||
      typeof draft.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
      draft.date < scope.start || draft.date > scope.end ||
      typeof draft.time !== "string" || (draft.time !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time)) ||
      !reservationStates.includes(draft.state) ||
      (draft.place !== undefined && !validReservationPlace(draft.place, scope))) return false;
  const date = new Date(draft.date + "T00:00:00Z");
  return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === draft.date;
}

function validList(value: unknown, scope: ChecklistScope): value is Reservation[] {
  if (!Array.isArray(value) || value.length > RESERVATION_LIMIT) return false;
  const ids = new Set<number>();
  return value.every(item => {
    if (!item || typeof item !== "object" || !Number.isSafeInteger(item.id) || item.id < 1 ||
      ids.has(item.id) || !validReservation(item, scope)) return false;
    ids.add(item.id);
    return true;
  });
}

// Corrupt/inaccessible records must never silently become an empty list.
export function readReservations(scope: ChecklistScope, storage: Access = () => localStorage): Reservation[] | null {
  try {
    const parsed: unknown = JSON.parse(storage().getItem(reservationKey(scope)) ?? "[]");
    return validList(parsed, scope) ? parsed : null;
  } catch { return null; }
}

export function writeReservations(scope: ChecklistScope, entries: Reservation[], storage: Access = () => localStorage): boolean {
  if (!validList(entries, scope)) return false;
  try { storage().setItem(reservationKey(scope), JSON.stringify(entries)); return true; }
  catch { return false; }
}

// Compare before writing to avoid replacing a newer snapshot from another tab.
export function saveReservationChange(
  scope: ChecklistScope, expected: Reservation[], next: Reservation[], storage: Access = () => localStorage,
): "saved" | "changed" | "failed" {
  const current = readReservations(scope, storage);
  if (current === null || JSON.stringify(current) !== JSON.stringify(expected)) return "changed";
  return writeReservations(scope, next, storage) ? "saved" : "failed";
}

export function updateReservation(scope: ChecklistScope, entries: Reservation[], draft: ReservationDraft, id: number | null): Reservation[] | null {
  const next = { ...draft, title: draft.title.trim() };
  if (!validReservation(next, scope)) return null;
  if (id !== null) {
    if (!entries.some(item => item.id === id)) return null;
    return entries.map(item => item.id === id ? { ...next, id } : item);
  }
  if (entries.length >= RESERVATION_LIMIT) return null;
  const ids = new Set(entries.map(item => item.id));
  let nextId = 1;
  while (ids.has(nextId)) nextId++;
  return [...entries, { ...next, id: nextId }];
}

export function orderedReservations(entries: readonly Reservation[], pendingOnly = false): Reservation[] {
  return entries.filter(item => !pendingOnly || item.state === "pending").sort((a, b) =>
    a.date.localeCompare(b.date) || (a.time || "99:99").localeCompare(b.time || "99:99") || a.id - b.id);
}
