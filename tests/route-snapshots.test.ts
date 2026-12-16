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
