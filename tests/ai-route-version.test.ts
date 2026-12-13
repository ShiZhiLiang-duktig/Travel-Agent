import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { ItineraryView } from "../web/src/api.js";
import { resolveAiRouteVersion } from "../web/src/ai-route-version.js";

const trip = (poi: string, is_backup = false): ItineraryView => ({
  label: poi, days: 1, total_cost: 0,
  items: [{ poi, city: "苏州", day: 1, start: "9:00", end: "10:00", walking_min: 5, stairs: 0,
    cost: 0, indoor: "indoor", source: "fixture", is_backup }],
});
const original = trip("户外园林");
const revised = trip("室内博物馆");
const verified = { post_pass: true, need_approval: false };

test("验证通过后依所选版本提供同一份行程，默认选择原行程", () => {
  assert.deepEqual(resolveAiRouteVersion(original, revised, verified, "original"), {
    version: "original", itinerary: original, revisedBlock: "",
  });
  assert.deepEqual(resolveAiRouteVersion(original, revised, verified, "revised"), {
    version: "revised", itinerary: revised, revisedBlock: "",
  });
});

test("待审批、校验失败或状态不明均回退原行程", () => {
  for (const status of [
    { post_pass: true, need_approval: true }, { post_pass: false, need_approval: false },
    { post_pass: true }, { need_approval: false }, null,
  ]) {
    const route = resolveAiRouteVersion(original, revised, status, "revised");
    assert.equal(route.version, "original");
    assert.equal(route.itinerary, original);
    assert.ok(route.revisedBlock);
  }
});

test("原行程缺失时仅允许采用确认可用的重规划，没有则为空", () => {
  assert.equal(resolveAiRouteVersion(null, revised, verified, "original").itinerary, revised);
  assert.equal(resolveAiRouteVersion(null, revised, { ...verified, need_approval: true }, "revised").version, null);
  assert.equal(resolveAiRouteVersion(null, revised, null, "revised").itinerary, null);
  assert.equal(resolveAiRouteVersion(null, trip("备用", true), verified, "revised").itinerary, null);
});

test("重新运行或清空导致旧重规划不存在，即使旧请求仍在也不会显示", () => {
  assert.equal(resolveAiRouteVersion(original, null, null, "revised").itinerary, original);
  assert.equal(resolveAiRouteVersion(null, null, null, "revised").itinerary, null);
});
