import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAiRouteVersion } from "../web/src/ai-route-version.ts";
import { makeSnapshot, readSnapshots, writeSnapshots, SNAPSHOT_LIMIT, snapshotKey } from "../web/src/route-snapshots.ts";
const route = (poi: string) => ({ label: "苏州", days: 1, total_cost: 10, items: [{
  poi, day: 1, start: "09:00", end: "10:00", city: "苏州", walking_min: 4, stairs: 0, indoor: "indoor", cost: 10,
  is_backup: false, source: "internal", privateExtra: "not stored",
}] });
const when = "2026-12-16T00:00:00Z";
test("snapshots retain only the displayed route fields, and the approved revision can differ from the original", () => {
  const orig = route("拙政园"), rev = route("苏州博物馆");
  for (const status of [null, {post_pass:false,need_approval:false}, {post_pass:true,need_approval:true}]) {
    const selected = resolveAiRouteVersion(orig,rev,status,"revised");
    assert.equal(makeSnapshot(selected.itinerary!,selected.version!,when,[])!.itinerary.items[0].poi, "拙政园");
  }
  const selected = resolveAiRouteVersion(orig,rev,{post_pass:true,need_approval:false},"revised");
  const snapshot = makeSnapshot(selected.itinerary!,selected.version!,when,[])!;
  assert.equal(snapshot.version,"revised");
  assert.equal(snapshot.itinerary.items[0].poi,"苏州博物馆");
  assert.doesNotMatch(JSON.stringify(snapshot),/internal|privateExtra/);
  rev.items[0].poi="changed";
  assert.equal(snapshot.itinerary.items[0].poi,"苏州博物馆");
});
test("local snapshots reopen per account and handle deletion and storage failures", () => {
  const map = new Map<string,string>();
  const storage = () => ({getItem:(key: string)=>map.get(key)??null,setItem:map.set.bind(map)});
  const one=makeSnapshot(route("拙政园"),"original",when,[])!;
  const two=makeSnapshot(route("苏州博物馆"),"revised",when,[one])!;
  assert.notEqual(one.id,two.id);
  assert.equal(makeSnapshot(route("拙政园"),"original",when,Array(SNAPSHOT_LIMIT).fill(one)),null);
  assert.ok(writeSnapshots(7,[one,two],storage));
  assert.deepEqual(readSnapshots(7,storage),[one,two]);
  assert.deepEqual(readSnapshots(8,storage),[]);
  assert.ok(writeSnapshots(7,[two],storage));
  assert.deepEqual(readSnapshots(7,storage),[two]);
  map.set(snapshotKey(7),'["bad"]');
  assert.equal(readSnapshots(7,storage),null);
  assert.equal(writeSnapshots(7,[],()=>{throw Error("quota")}),false);
});

test("manual snapshots retain independent ordered copies and reopen alongside existing AI records", () => {
  const garden = route("拙政园").items[0];
  const museum = { ...route("苏州博物馆").items[0], start: "10:00", end: "11:00" };
  const draft = { ...route("拙政园"), items: [garden, museum] };
  const dates = {start:"2026-12-20", end:"2026-12-21"};
  const ai = makeSnapshot(route("AI路线"), "original", when, [])!;
  const first = makeSnapshot(draft, "manual", when, [ai], dates)!;
  draft.items.reverse();
  dates.start = "2026-12-21";
  const second = makeSnapshot(draft, "manual", when, [ai, first], dates)!;
  const map = new Map<string,string>();
  const storage = () => ({getItem:(key: string)=>map.get(key)??null,setItem:map.set.bind(map)});
  assert.ok(writeSnapshots(7, [second, first, ai], storage));
  const records = readSnapshots(7, storage)!;
  assert.deepEqual(records.map(r => r.version), ["manual", "manual", "original"]);
  assert.deepEqual(records.slice(0,2).map(r => r.itinerary.items.map(i => i.poi)), [
    ["苏州博物馆", "拙政园"], ["拙政园", "苏州博物馆"],
  ]);
  assert.deepEqual(records[1].dates, {start:"2026-12-20", end:"2026-12-21"});
  assert.deepEqual(readSnapshots(8, storage), []);
});

test("manual snapshots do not invent dates, cannot save an empty plan, and reject corrupted dates", () => {
  const map = new Map<string,string>();
  const storage = () => ({getItem:(key: string)=>map.get(key)??null,setItem:map.set.bind(map)});
  const city = route("拙政园");
  for (const dates of [undefined, {start:"",end:""}, {start:"2026-02-30",end:"2026-03-01"},
    {start:"2026-12-20",end:"2026-12-19"}]) {
    const snapshot = makeSnapshot(city, "manual", when, [], dates)!;
    assert.equal(snapshot.dates, undefined);
    assert.ok(writeSnapshots(7,[snapshot],storage));
    assert.deepEqual(readSnapshots(7,storage),[snapshot]);
  }
  assert.equal(makeSnapshot({...city,items:[]},"manual",when,[]),null);
  const snapshot = makeSnapshot(city, "manual", when, [])!;
  map.set(snapshotKey(7),JSON.stringify([{...snapshot,dates:{start:"",end:""}}]));
  assert.equal(readSnapshots(7,storage),null);
});
