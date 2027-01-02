import { strict as assert } from "node:assert";
import { test } from "node:test";
import { tripChecklistScope } from "../web/src/trip-checklist.js";
import {
  orderedReservations, readReservations, reservationKey, RESERVATION_LIMIT, updateReservation, validReservation,
  writeReservations, saveReservationChange, type ReservationDraft, reservationChoices, canSaveReservationPlace,
} from "../web/src/trip-reservations.js";

const scope = (id = 1, cities = ["苏州", "上海"], start = "2026-12-31", end = "2027-01-03") =>
  tripChecklistScope(id, cities, start, end)!;
const draft: ReservationDraft = { title: " 门票 ", date: "2027-01-01", time: "10:00", state: "pending" };

test("预约：行程日期校验、排序、状态筛选、编辑、数量上限", () => {
  const trip = scope();
  for (const patch of [{date:"2027-02-01"}, {time:"24:00"}, {title:" "}, {title:"x".repeat(81)}]) {
    assert.equal(validReservation({...draft,...patch}, trip), false);
  }
  assert.equal(validReservation({...draft,date:"2027-02-30"}, scope(1, ["苏州"], "2027-02-01", "2027-03-03")), false);
  const first = updateReservation(trip, [], draft, null)!;
  assert.equal(first[0].title, "门票");
  const second = updateReservation(trip, first, {...draft,title:"餐厅",time:"",state:"booked"}, null)!;
  const third = updateReservation(trip, second, {...draft,title:"酒店",date:"2026-12-31",time:"",state:"cancelled"}, null)!;
  assert.deepEqual(orderedReservations(third).map(row=>row.title), ["酒店","门票","餐厅"]);
  assert.deepEqual(orderedReservations(third,true).map(row=>row.title), ["门票"]);
  const edited = updateReservation(trip, third, {...draft,title:"新门票",state:"booked"},first[0].id)!;
  assert.equal(edited[0].id, first[0].id);
  assert.equal(edited[0].state, "booked");
  assert.equal(first[0].state, "pending");
  assert.equal(updateReservation(trip, edited, draft, 999), null);
  assert.equal(updateReservation(trip, Array.from({length:RESERVATION_LIMIT},(_,i)=>({...draft,id:i+1})), draft,null), null);
});

test("预约：刷新、账号/城市/日期隔离，损坏或写入失败保留原始数据", () => {
  const trip = scope();
  const map = new Map<string,string>();
  const storage = () => ({getItem:(key:string)=>map.get(key)??null,setItem:(key:string, value:string)=>{map.set(key,value);}});
  const entries = updateReservation(trip, [], draft, null)!;
  assert.deepEqual(readReservations(trip, storage), []);
  assert.equal(writeReservations(trip, entries, storage), true);
  assert.deepEqual(readReservations(scope(1,[" 上海 ","苏州","苏州"]),storage), entries);
  for (const other of [scope(2),scope(1,["杭州"]),scope(1,["上海","苏州"],"2027-01-01","2027-01-03")]) {
    assert.deepEqual(readReservations(other,storage), []);
  }
  assert.equal(saveReservationChange(trip, [], [], storage),"changed");
  assert.equal(saveReservationChange(trip, entries, [], ()=>({...storage(),setItem:()=>{throw Error("quota");}})),"failed");
  assert.equal(saveReservationChange(trip, entries, [], storage),"saved");
  assert.deepEqual(readReservations(trip,storage),[]);
  assert.equal(writeReservations(trip, entries, storage),true);
  assert.equal(writeReservations(trip, [], ()=>{throw new Error("quota");}),false);
  assert.deepEqual(readReservations(trip, storage),entries);
  assert.equal(writeReservations(trip, [...entries,...entries],storage),false);
  assert.deepEqual(readReservations(trip, storage),entries);
  map.set(reservationKey(trip),'[{"id":1,"title":"旧记录","date":"2027-01-01","time":"","state":"unknown"}]');
  assert.equal(readReservations(trip,storage),null);
  assert.match(map.get(reservationKey(trip))!,/旧记录/);
  assert.equal(readReservations(trip,()=>{throw Error("blocked");}),null);
});

test("预约关联选择、旧关联保留/取消、精确身份、失效草稿和存储回归", () => {
  const trip = scope();
  const a = {id:"local-A",name:"同名馆",city:"苏州",day:2,order:0,lat:31,lng:120};
  const b = {...a,id:"local-B",order:1};
  const old = {id:a.id,name:a.name,city:a.city};
  const choices = reservationChoices(trip,"local",[a,b]);
  assert.equal(choices.length,2);
  assert.deepEqual(reservationChoices(trip,"online",[a,b]),[]);
  assert.deepEqual(reservationChoices(trip,"local",[a,{...b,id:a.id}]),[]);
  assert.deepEqual(reservationChoices(trip,"local",[a,{...b,order:0}]),[]);
  assert.deepEqual(reservationChoices(trip,"local",[{...a,day:9}]),[]);
  assert.equal(canSaveReservationPlace(old,undefined,choices),true);
  const replacement = reservationChoices(trip,"local",[b]);
  assert.equal(canSaveReservationPlace(old,undefined,replacement),false);
  assert.equal(canSaveReservationPlace(old,old,replacement),true);
  assert.equal(canSaveReservationPlace(undefined,old,replacement),true);
  assert.equal(canSaveReservationPlace({...old,name:"另一个"},undefined,choices),false);
  assert.equal(validReservation({...draft,place:{...old,id:"online-X"}},trip),false);
  assert.equal(validReservation({...draft,place:{...old,id:"x".repeat(257)}},trip),false);
  assert.equal(validReservation({...draft,place:{...old,city:"北京"}},trip),false);
  const linked = updateReservation(trip,[],{...draft,place:old},null)!;
  const map = new Map<string,string>();
  const storage=()=>({getItem:(key:string)=>map.get(key)??null,setItem:(k:string,v:string)=>{map.set(k,v);}});
  assert.equal(writeReservations(trip,linked,storage),true);
  assert.deepEqual(readReservations(trip,storage),linked);
  assert.deepEqual(readReservations(scope(2),storage),[]);
  const edited = updateReservation(trip,linked,{...draft,place:undefined},linked[0].id)!;
  assert.equal(saveReservationChange(trip,linked,edited,()=>({...storage(),setItem:()=>{throw Error("quota");}})),"failed");
  assert.deepEqual(readReservations(trip,storage),linked);
  assert.equal(saveReservationChange(trip,linked,edited,storage),"saved");
  assert.equal(readReservations(trip,storage)![0].place,undefined);
});
