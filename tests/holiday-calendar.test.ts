import assert from "node:assert/strict";
import { test } from "node:test";
import {
  HOLIDAYS, holidayApplyError, holidayAvailableDates, holidayDraft, holidayDays,
} from "../web/src/holiday-calendar.js";

const today = "2026-12-27";
const newYear = HOLIDAYS[0];
const spring = HOLIDAYS[1];

test("2027 official calendar contains seven exact ranges, with separate makeup workdays", () => {
  assert.deepEqual(HOLIDAYS.map(h => [h.start, h.end, holidayDays(h.start, h.end), h.workdays]), [
    ["2027-01-01", "2027-01-03", 3, []],
    ["2027-02-05", "2027-02-13", 9, ["2027-01-31", "2027-02-14"]],
    ["2027-04-03", "2027-04-05", 3, []],
    ["2027-05-01", "2027-05-05", 5, ["2027-05-08"]],
    ["2027-06-09", "2027-06-09", 1, []],
    ["2027-09-15", "2027-09-15", 1, []],
    ["2027-10-01", "2027-10-07", 7, ["2027-09-26", "2027-10-09"]],
  ]);
  assert.equal(holidayAvailableDates(spring, today).length, 9);
  assert.deepEqual(holidayDraft(newYear, today), {holidayId:"new-year",start:"2027-01-01",end:"2027-01-03"});
  assert.equal(holidayApplyError(holidayDraft(newYear, today), today), "");
  assert.equal(holidayDays("2027-02-29", "2027-03-01"), 0);
  assert.equal(holidayDays("2026-12-31", "2027-01-01"), 2);
});

test("long or partly elapsed holidays require explicit dates and a valid range of at most seven days", () => {
  assert.deepEqual(holidayDraft(spring, today), {holidayId:"spring",start:"",end:""});
  assert.match(holidayApplyError({holidayId:"spring",start:spring.start,end:spring.end},today), /7 天/);
  const subset = {holidayId:"spring",start:"2027-02-05",end:"2027-02-11"};
  assert.equal(holidayApplyError(subset,today,[1,7]), "");
  assert.match(holidayApplyError(subset,today,[8]), /手动路线/);
  assert.match(holidayApplyError(subset,today,[NaN]), /手动路线/);
  assert.match(holidayApplyError(subset,"2027-02-06"), /有效/);
  assert.match(holidayApplyError({...subset,end:"2027-02-14"},today), /有效/);
  assert.match(holidayApplyError({...subset,start:"2027-02-29"},today), /有效/);
  assert.match(holidayApplyError({...subset,holidayId:"other"},today), /未过|已过|2027/);
  assert.deepEqual(holidayAvailableDates(newYear,"2027-01-02"),["2027-01-02","2027-01-03"]);
  assert.deepEqual(holidayDraft(newYear,"2027-01-02"),{holidayId:"new-year",start:"",end:""});
  assert.match(holidayApplyError(holidayDraft(newYear,"2027-01-04"),"2027-01-04"), /该假期已过/);
  assert.equal(HOLIDAYS.flatMap(h => holidayAvailableDates(h,"2028-01-01")).length,0);
});
