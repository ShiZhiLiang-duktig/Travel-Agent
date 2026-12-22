import { strict as assert } from "node:assert";
import { test } from "node:test";
import { tripChecklistScope } from "../web/src/trip-checklist.js";
import { journalDayCount, journalKey, readJournal, writeJournal } from "../web/src/trip-journal.js";
test("旅行日记按账号、行程和相对日期隔离，失败不抹掉上次保存", () => {
  const scope = (id: number, city = "苏州") => tripChecklistScope(id, [city], "2026-12-22", "2026-12-24")!;
  const map = new Map<string, string>();
  const storage = () => ({getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>{map.set(key,value);}});
  const key = journalKey(scope(1));
  assert.equal(journalDayCount(scope(1)), 3);
  assert.deepEqual(readJournal(key,storage), {});
  assert.equal(writeJournal(key,{"2":"雨天去了博物馆"},storage), true);
  assert.equal(writeJournal(key,{},()=>{throw Error("quota");}), false);
  assert.deepEqual(readJournal(key,storage), {"2":"雨天去了博物馆"});
  assert.deepEqual(readJournal(journalKey(scope(2)),storage), {});
  assert.deepEqual(readJournal(journalKey(scope(1,"杭州")),storage), {});
  map.set(key,'{"2":{"unsafe":true}}');
  assert.equal(readJournal(key,storage), null);
});
