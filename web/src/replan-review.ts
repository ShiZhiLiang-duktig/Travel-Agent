import type { ItineraryItemView, ItineraryView } from "./api";

export type ReplanChange =
  | { kind: "added"; after: ItineraryItemView }
  | { kind: "removed"; before: ItineraryItemView }
  | { kind: "rescheduled"; before: ItineraryItemView; after: ItineraryItemView };

const placeKey = (item: ItineraryItemView) => JSON.stringify([item.city, item.poi]);
const order = (a: ItineraryItemView, b: ItineraryItemView) =>
  a.day - b.day || a.start.localeCompare(b.start) || a.end.localeCompare(b.end) ||
  a.city.localeCompare(b.city) || a.poi.localeCompare(b.poi);

const sameSlot = (a: ItineraryItemView, b: ItineraryItemView) =>
  a.day === b.day && a.start === b.start && a.end === b.end;

function groupByPlace(items: ItineraryItemView[]) {
  const groups = new Map<string, ItineraryItemView[]>();
  for (const item of items) {
    if (item.is_backup) continue;
    const key = placeKey(item);
    const group = groups.get(key);
    if (group) group.push(item);
    else groups.set(key, [item]);
  }
  return groups;
}

export function buildReplanReview(base: ItineraryView, replanned: ItineraryView) {
  const before = groupByPlace(base.items);
  const after = groupByPlace(replanned.items);
  const changes: ReplanChange[] = [];
  for (const key of new Set([...before.keys(), ...after.keys()])) {
    const previous = before.get(key) ?? [];
    const next = [...(after.get(key) ?? [])];
    const remaining = previous.filter((item) => {
      const index = next.findIndex((candidate) => sameSlot(item, candidate));
      if (index < 0) return true;
      next.splice(index, 1);
      return false;
    });

    // 如果重复访问同一地点，只有一进一出时才能可靠地归为改期。
    if (remaining.length === 1 && next.length === 1) {
      changes.push({ kind: "rescheduled", before: remaining[0], after: next[0] });
    } else {
      for (const item of remaining) changes.push({ kind: "removed", before: item });
      for (const item of next) changes.push({ kind: "added", after: item });
    }
  }

  const focus = (change: ReplanChange) => change.kind === "removed" ? change.before : change.after;
  changes.sort((a, b) => order(focus(a), focus(b)));
  const days = new Map<number, ReplanChange[]>();
  for (const change of changes) {
    const day = focus(change).day;
    const group = days.get(day);
    if (group) group.push(change);
    else days.set(day, [change]);
  }
  return Array.from(days, ([day, changes]) => ({ day, changes }));
}
