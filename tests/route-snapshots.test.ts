import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveAiRouteVersion } from "../web/src/ai-route-version.ts";
import { makeSharedSnapshot, parseShareLink, makeSnapshot, toggleSnapshotVisit, readSnapshots, writeSnapshots, SNAPSHOT_LIMIT, snapshotKey } from "../web/src/route-snapshots.ts";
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

test("visit progress uses immutable stop positions even for duplicate names and different days", () => {
  const base = route("同名地点");
  const trip = {...base, days:3, items:[base.items[0], {...base.items[0], day:2}, {...base.items[0],day:2,start:"11:00"}]};
  const original=makeSnapshot(trip,"manual",when,[])!;
  const other=makeSnapshot(trip,"manual",when,[original])!;
  const progress=toggleSnapshotVisit(toggleSnapshotVisit(original,1),2);
  assert.deepEqual(progress.visited,[1,2]);
  assert.equal(original.visited,undefined);
  assert.equal(other.visited,undefined);
  assert.deepEqual(progress.itinerary,original.itinerary);
  const undo=toggleSnapshotVisit(progress,1);
  assert.deepEqual(undo.visited,[2]);
  for(const index of [-1,3,0.5,NaN]) assert.equal(toggleSnapshotVisit(undo,index),undo);
  const map = new Map<string,string>();
  const storage = () => ({getItem:(key: string)=>map.get(key)??null,setItem:map.set.bind(map)});
  assert.ok(writeSnapshots(7,[undo,other],storage));
  assert.deepEqual(readSnapshots(7,storage),[undo,other]);
  assert.deepEqual(readSnapshots(8,storage),[]);
  assert.equal(writeSnapshots(7,[progress,other],()=>{throw Error("quota")}),false);
  assert.deepEqual(readSnapshots(7,storage),[undo,other]);
  assert.ok(writeSnapshots(7,[other],storage));
  assert.deepEqual(readSnapshots(7,storage),[other]);
  for (const visited of [[0,0],[3],[-1],"2"]) {
    map.set(snapshotKey(7),JSON.stringify([{...undo,visited}]));
    assert.equal(readSnapshots(7,storage),null);
  }
});

test("shared links are local and only a valid public snapshot for that slug can be copied", () => {
  const origin = "https://travel.example";
  assert.equal(parseShareLink(origin + "/base/#/s/Abcd_9", origin), "Abcd_9");
  assert.equal(parseShareLink("#/s/Abcd_9", origin), "Abcd_9");
  for (const bad of ["https://evil.example/#/s/Abcd_9", "blob:https://travel.example/id#/s/Abcd_9", "https://user@travel.example/#/s/Abcd_9", "#/s/x", "#/s/Abcd_9/extra"])
    assert.equal(parseShareLink(bad, origin), null, bad);
  const itinerary = route("博物馆");
  const payload = { slug: "Abcd_9", itinerary, expense: "private", startDate: "2026-12-19" };
  const saved = makeSharedSnapshot(payload, "Abcd_9", when, [])!;
  assert.equal(saved.version, "shared");
  assert.equal(saved.shareSlug, "Abcd_9");
  assert.doesNotMatch(JSON.stringify(saved), /private|internal|2026-12-19/);
  assert.equal(makeSharedSnapshot(payload, "Other", when, []), null);
  assert.equal(makeSharedSnapshot(payload, "Abcd_9", when, [saved]), null);
  assert.equal(makeSharedSnapshot(payload, "Abcd_9", when, Array(SNAPSHOT_LIMIT).fill(saved)), null);
  itinerary.items[0].start = "not a time";
  assert.equal(makeSharedSnapshot(payload, "Abcd_9", when, []), null);
  const storage = () => ({ getItem: (key: string) => key === snapshotKey(1) ? JSON.stringify([saved]) : null,
    setItem: () => {} });
  assert.deepEqual(readSnapshots(1, storage), [saved]);
  assert.deepEqual(readSnapshots(2, storage), []);
});

test("shared-stop reuse resolves only explicit same-name local candidates and appends without copying shared fields", async () => {
  const { sharedStopCandidates, previewSharedStops } = await import("../web/src/shared-stop-import.ts");
  const shared = makeSharedSnapshot({slug:"Abcd_9", itinerary:route("博物馆")}, "Abcd_9", when, [])!;
  const before = JSON.stringify(shared);
  const suzhou = {id:"s",name:"博物馆",city:"苏州",category:"景点",lat:31.2,lng:120.5,price_per_person:25,visit_minutes:90};
  const shanghai = {...suzhou,id:"sh",city:"上海",lat:31.1,lng:121.4};
  const other = {...suzhou,id:"x",name:"另一博物馆"};
  const bad = {...suzhou,id:"bad",lat:NaN};
  assert.deepEqual(sharedStopCandidates(shared.itinerary.items[0].poi,"苏州",[suzhou,shanghai,suzhou,other,bad]),[suzhou]);
  assert.deepEqual(sharedStopCandidates("博物馆","上海",[suzhou,shanghai]),[shanghai]);
  assert.deepEqual(sharedStopCandidates("未知","苏州",[suzhou]),[]);
  const draft = [{id:"original",name:"平江路",city:"苏州",day:1,order:4,lat:31.3,lng:120.6}];
  const oldDraft = JSON.stringify(draft);
  const preview = previewSharedStops(draft,[shanghai,suzhou,suzhou],2,2,["苏州","上海"]);
  assert.equal(preview.duplicates,1);
  assert.equal(preview.invalid,0);
  assert.deepEqual(preview.additions.map(stop=>[stop.id,stop.day,stop.order,stop.cost,stop.visit_minutes]),[["sh",2,5,25,90],["s",2,6,25,90]]);
  assert.equal(preview.additions[0].lng,121.4);
  assert.equal(preview.additions[0].walking_minutes,undefined);
  assert.equal(JSON.stringify(draft),oldDraft);
  assert.equal(JSON.stringify(shared),before);
  assert.equal(previewSharedStops([...draft,...preview.additions],[shanghai],2,2,["上海"]).duplicates,1);
  assert.equal(previewSharedStops(draft,[shanghai],3,2,["上海"]).invalid,1);
  assert.equal(previewSharedStops(draft,[shanghai],1,2,["苏州"]).invalid,1);
});
