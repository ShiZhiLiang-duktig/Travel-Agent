import type { ChecklistScope } from "./trip-checklist";

export const RESERVATION_LIMIT = 80;
export const RESERVATION_TITLE_LIMIT = 80;
export const reservationStates = ["pending", "booked", "cancelled"] as const;
export type ReservationState = typeof reservationStates[number];
export const reservationLabels: Record<ReservationState, string> = {
  pending: "待预约", booked: "已预约", cancelled: "已取消",
};
export type ReservationDraft = { title: string; date: string; time: string; state: ReservationState };
export type Reservation = ReservationDraft & { id: number };
type Access = () => Pick<Storage, "getItem" | "setItem">;
export const reservationKey = (scope: ChecklistScope) => "tw_trip_reservations_v1:" + scope.key;

export function validReservation(draft: ReservationDraft, scope: ChecklistScope): boolean {
  if (typeof draft.title !== "string" || !draft.title.trim() || draft.title.length > RESERVATION_TITLE_LIMIT ||
      typeof draft.date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(draft.date) ||
      draft.date < scope.start || draft.date > scope.end ||
      typeof draft.time !== "string" || (draft.time !== "" && !/^([01]\d|2[0-3]):[0-5]\d$/.test(draft.time)) ||
      !reservationStates.includes(draft.state)) return false;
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
