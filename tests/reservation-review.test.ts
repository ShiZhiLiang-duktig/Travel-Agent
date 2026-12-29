import { strict as assert } from "node:assert";
import { test } from "node:test";
import { tripChecklistScope } from "../web/src/trip-checklist.js";
import { currentReviewItinerary, reviewDates, reviewReservationsForDay } from "../web/src/reservation-review.js";
import type { ItineraryView, ItineraryItemView } from "../web/src/api.js";
import type { Reservation } from "../web/src/trip-reservations.js";

const scope = tripChecklistScope(31, ["上海", "苏州"], "2026-12-31", "2027-01-02")!;
const stop = (overrides: Partial<ItineraryItemView> = {}): ItineraryItemView => ({
  day: 2, start: "13:30", end: "15:00", poi: "示例博物馆", city: "苏州", walking_min: 15,
  stairs: 0, indoor: "indoor", cost: 0, is_backup: false, source: "景点", ...overrides,
});
const itinerary: ItineraryView = { label: "手动路线", days: 3, total_cost: 0, items: [
  stop({day: 1, poi: "上海站"}),
  stop(),
  stop({poi: "跨日异常", start: "23:00", end: "25:00"}),
  stop({poi: "倒序异常", start: "16:00", end: "14:00"}),
  stop({poi: "空时段", start: "16:00", end: "16:00"}),
  stop({poi: "备用场馆", is_backup: true}),
] };
const reservation = (id: number, time: string, date = "2027-01-01", state: Reservation["state"] = "booked"): Reservation =>
  ({ id, time, date, state, title: "预约" + id });

test("跨年当天核对左闭右开；只看已预约，排除备用与无效区间", () => {
  assert.deepEqual(reviewDates(scope), ["2026-12-31","2027-01-01","2027-01-02"]);
  const review = reviewReservationsForDay(scope,itinerary,"2027-01-01",[
    reservation(1,"14:00"), reservation(2,"15:00"), reservation(3,"13:30"), reservation(4,""),
    reservation(5,"14:00","2027-01-01","cancelled"), reservation(6,"14:00","2027-01-01","pending"),
    reservation(7,"14:00","2026-12-31"),
  ])!;
  assert.equal(review.day,2);
  assert.equal(review.visits.length,1);
  assert.equal(review.invalid.length,3);
  assert.equal(review.backups,1);
  assert.deepEqual(review.rows.map(r=>[r.reservation.id,r.timed,r.hits.map(hit=>hit.item.poi)]),
    [[3,true,["示例博物馆"]],[1,true,["示例博物馆"]],[2,true,[]],[4,false,[]]]);
  assert.equal(reviewReservationsForDay(scope,itinerary,"2027-01-03",[]),null);
  assert.equal(reviewReservationsForDay(scope,itinerary,"2027-01-02",[] )!.visits.length,0);
});
test("仅已应用且当前同 scope 的显示行程可核对，同长度改期或改路线不能沿用", () => {
  assert.equal(currentReviewItinerary(scope,scope.key,itinerary,itinerary),itinerary);
  assert.equal(currentReviewItinerary(scope,null,itinerary,itinerary),null);
  const shifted = tripChecklistScope(31,["上海","苏州"],"2027-01-01","2027-01-03")!;
  assert.equal(currentReviewItinerary(shifted,scope.key,itinerary,itinerary),null);
  const other = tripChecklistScope(32,["上海","苏州"],scope.start,scope.end)!;
  assert.equal(currentReviewItinerary(other,scope.key,itinerary,itinerary),null);
  assert.equal(currentReviewItinerary(scope,scope.key,itinerary,{...itinerary,items:itinerary.items.map(i=>({...i,poi:"已变更"}))}),null);
  assert.equal(currentReviewItinerary(scope,scope.key,null,itinerary),null);
  const tooLong = tripChecklistScope(31,["苏州"],"2027-01-01","2027-01-08")!;
  assert.deepEqual(reviewDates(tooLong),[]);
  assert.equal(currentReviewItinerary(tooLong,tooLong.key,itinerary,itinerary),null);
});
