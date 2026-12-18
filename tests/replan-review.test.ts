import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { ItineraryItemView, ItineraryView } from "../web/src/api.js";
import { buildReplanReview } from "../web/src/replan-review.js";

function stop(poi: string, overrides: Partial<ItineraryItemView> = {}): ItineraryItemView {
  return { poi, city: "苏州", day: 1, start: "09:00", end: "10:00", walking_min: 5,
    stairs: 0, indoor: "indoor", cost: 20, is_backup: false, source: "fixture", ...overrides };
}
const trip = (...items: ItineraryItemView[]): ItineraryView =>
  ({ items, label: "fixture", days: 3, total_cost: 20 * items.length });

test("重规划逐日列出移除、新增与改期，跳过未变与备用地点", () => {
  const garden = stop("户外园林");
  const museum = stop("室内博物馆", { start: "10:00", end: "11:00" });
  const oldLunch = stop("午餐", { start: "12:00", end: "13:00" });
  const newLunch = { ...oldLunch, day: 2, start: "12:30" };
  const unchanged = stop("书店", { day: 3 });
  const backup = stop("备用展馆", { is_backup: true });
  assert.deepEqual(buildReplanReview(trip(oldLunch, garden, unchanged), trip(newLunch, backup, unchanged, museum)), [
    { day: 1, changes: [{ kind: "removed", before: garden }, { kind: "added", after: museum }] },
    { day: 2, changes: [{ kind: "rescheduled", before: oldLunch, after: newLunch }] },
  ]);
});

test("异地同名景点不是改期，正式行程与备选转换不误报", () => {
  const sameNameA = stop("博物馆");
  const sameNameB = stop("博物馆", { city: "杭州" });
  assert.deepEqual(buildReplanReview(trip(sameNameA), trip(sameNameB)).flatMap(d => d.changes.map(c => c.kind)).sort(), ["added", "removed"]);
  assert.deepEqual(buildReplanReview(trip({ ...sameNameA, is_backup: true }), trip(sameNameA)), [
    { day: 1, changes: [{ kind: "added", after: sameNameA }] },
  ]);
});

test("重复地点先消去完全相同的时段，只将无歧义的剩余访问标为改期", () => {
  const morning = stop("商场");
  const afternoon = stop("商场", { start: "14:00", end: "15:00" });
  const swapped = { ...afternoon, day: 2 };
  assert.deepEqual(buildReplanReview(trip(morning, afternoon), trip(swapped, morning)), [
    { day: 2, changes: [{ kind: "rescheduled", before: afternoon, after: swapped }] },
  ]);
  const ambiguous = buildReplanReview(trip(morning, afternoon), trip({ ...morning, day: 2 }, swapped));
  assert.deepEqual(ambiguous.flatMap(d => d.changes.map(c => c.kind)), ["removed", "removed", "added", "added"]);
});

test("没有地点或时段变化时返回空结果，包括仅排序与备用变化", () => {
  const museum = stop("博物馆");
  const garden = stop("园林", { day: 2 });
  const backup = stop("美术馆", { is_backup: true });
  assert.deepEqual(buildReplanReview(trip(museum, garden), trip(backup, garden, museum)), []);
  assert.deepEqual(buildReplanReview(trip(), trip()), []);
});

test("归档对照按选中版本比较，反向切换时颠倒变化，不修改快照", () => {
  const garden = stop("户外园林");
  const museum = stop("室内博物馆", { start: "10:00", end:"11:00" });
  const original = trip(garden), alternate = trip(museum);
  const before = JSON.stringify([original, alternate]);
  assert.deepEqual(buildReplanReview(original, alternate), [{ day:1, changes:[
    {kind:"removed",before:garden},{kind:"added",after:museum},
  ] }]);
  assert.deepEqual(buildReplanReview(alternate, original), [{ day:1, changes:[
    {kind:"added",after:garden},{kind:"removed",before:museum},
  ] }]);
  assert.deepEqual(buildReplanReview(original, original), []);
  assert.equal(JSON.stringify([original, alternate]), before);
});
