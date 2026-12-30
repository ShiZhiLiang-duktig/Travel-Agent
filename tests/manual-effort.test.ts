import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { ManualStop } from "../web/src/api.js";
import { checkManualEffort, effortDates, effortFingerprint, effortLimits } from "../web/src/manual-effort.js";

const stop = (id: string, day: number, walking: number | undefined, stairs: number | undefined, order = 0): ManualStop =>
  ({id, name:id, day, order, lat:31, lng:121, city:"苏州", walking_minutes:walking, stairs});
const dates = effortDates("2026-12-31", "2027-01-02");

test("体力核对：跨年分天，整数上限校验（含零），路线、日期或输入变化不复用结果", () => {
  assert.deepEqual(dates,["2026-12-31","2027-01-01","2027-01-02"]);
  assert.deepEqual(effortDates("2027-02-30","2027-03-01"), []);
  assert.deepEqual(effortDates("2027-01-01","2027-01-08"), []);
  assert.deepEqual(effortDates("2027-01-01","2026-12-31"), []);
  assert.deepEqual(effortLimits("0","0"),{walking:0,stairs:0});
  assert.deepEqual(effortLimits("1440","100000"),{walking:1440,stairs:100000});
  for (const [walk,steps] of [["","0"],["1",""],["-1","0"],["1.5","0"],["1e2","0"],["1441","1"],["1","100001"]]) {
    assert.equal(effortLimits(walk,steps),null);
  }
  const route = [stop("first",1,10,3)];
  const signature = effortFingerprint(route,dates[0],dates[2],"20","5");
  assert.notEqual(effortFingerprint(route,dates[1],"2027-01-03","20","5"),signature);
  assert.notEqual(effortFingerprint(route,dates[0],dates[2],"15","5"),signature);
  assert.notEqual(effortFingerprint([{...route[0],day:2}],dates[0],dates[2],"20","5"),signature);
  assert.notEqual(effortFingerprint([{...route[0],stairs:4}],dates[0],dates[2],"20","5"),signature);
});

test("体力核对：逐点累加自设日限，在线占位/零/缺失/非法分天不作确认或静默忽略", () => {
  const route = [
    stop("local-a",1,40,5,2),stop("local-b",1,25,10,1),
    stop("online-xyz",1,15,0,3),stop("missing",1,undefined,undefined,4),
    stop("zero",1,0,0,5), stop("invalid",1,-1,Infinity,6),
    stop("equal",2,50,12),stop("out-of-range",4,100,100),stop("fraction-day",1.5,100,100),
  ];
  const limits = {walking:50,stairs:12};
  const report = checkManualEffort(route,dates,limits);
  const [first,second,third]=report.days;
  assert.deepEqual(first.walking,{total:65,known:2,unknown:4,limit:50,state:"over"});
  assert.deepEqual(first.stairs,{total:15,known:2,unknown:4,limit:12,state:"over"});
  assert.deepEqual(first.contributions.map(c=>c.stop.id),["local-b","local-a","online-xyz","missing","zero","invalid"]);
  assert.deepEqual(first.contributions.slice(2).map(c=>[c.walking.reason,c.stairs.reason]),[
    ["online","online"],["missing","missing"],["zero","zero"],["missing","missing"],
  ]);
  assert.equal(second.walking.state,"within-estimate");
  assert.equal(second.stairs.state,"within-estimate");
  assert.equal(third.walking.state,"empty");
  assert.deepEqual(report.unassigned.map(s=>s.id),["out-of-range","fraction-day"]);
  assert.equal(checkManualEffort([stop("missing",1,undefined,0)],dates,limits).days[0].walking.state,"unknown");
  const partial = checkManualEffort([stop("local",1,25,5),stop("online-abc",1,15,0)],dates,limits).days[0];
  assert.deepEqual(partial.walking,{total:25,known:1,unknown:1,limit:50,state:"unknown"});
  assert.deepEqual(partial.stairs,{total:5,known:1,unknown:1,limit:12,state:"unknown"});
  assert.equal(route[0].walking_minutes,40);
});
