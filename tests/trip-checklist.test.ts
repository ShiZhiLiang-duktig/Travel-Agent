import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT, readChecklist, tripChecklistScope, updateChecklist, writeChecklist,
  type ChecklistItem, planChecklistTemplate, readChecklistTemplate, writeChecklistTemplate,
} from "../web/src/trip-checklist.js";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}
const dates = ["2026-12-20", "2026-12-22"] as const;
const scope = tripChecklistScope(1, ["苏州", "杭州"], ...dates)!;

test("同一账号与城市集合及日期恢复清单，不同账号、城市或日期隔离", () => {
  const store = memoryStorage();
  const getStorage = () => store;
  const items = updateChecklist([], { type: "add", text: "身份证" });
  assert.equal(writeChecklist(scope.key, items, getStorage), true);
  const sameTrip = tripChecklistScope(1, [" 杭州 ", "杭州", "苏州"], ...dates)!;
  assert.equal(sameTrip.key, scope.key);
  assert.deepEqual(readChecklist(sameTrip.key, getStorage).items, items);
  for (const different of [
    tripChecklistScope(2, ["苏州", "杭州"], ...dates),
    tripChecklistScope(1, ["杭州"], ...dates),
    tripChecklistScope(1, ["苏州", "杭州"], "2026-12-20", "2026-12-24"),
  ]) {
    assert.deepEqual(readChecklist(different!.key, getStorage).items, []);
  }
});

test("无目的地、无有效日期、反向日期或无有效账号时不创建清单", () => {
  assert.equal(tripChecklistScope(1, [], ...dates), null);
  assert.equal(tripChecklistScope(1, ["苏州"], "", dates[1]), null);
  assert.equal(tripChecklistScope(1, ["苏州"], "2026-02-31", dates[1]), null);
  assert.equal(tripChecklistScope(1, ["苏州"], dates[1], dates[0]), null);
  assert.equal(tripChecklistScope(0, ["苏州"], ...dates), null);
});

test("添加、勾选和删除，拒绝空文本与超出数量，最后一项删除后移除本地条目", () => {
  const store = memoryStorage();
  const getStorage = () => store;
  const empty: ChecklistItem[] = [];
  assert.equal(updateChecklist(empty, { type: "add", text: "  " }), empty);
  const prepared = updateChecklist(empty, { type: "add", text: "  带雨伞  " });
  const completed = updateChecklist(prepared, { type: "toggle", id: prepared[0].id });
  assert.deepEqual(completed, [{ id: 1, text: "带雨伞", done: true }]);
  assert.equal(writeChecklist(scope.key, completed, getStorage), true);
  assert.deepEqual(readChecklist(scope.key, getStorage).items, completed);
  const deleted = updateChecklist(completed, { type: "remove", id: completed[0].id });
  assert.equal(writeChecklist(scope.key, deleted, getStorage), true);
  assert.equal(store.getItem(scope.key), null);
  let many = empty;
  for (let i = 0; i < MAX_CHECKLIST_ITEMS; i++) many = updateChecklist(many, { type: "add", text: "证".repeat(100) });
  assert.equal(many.length, MAX_CHECKLIST_ITEMS);
  assert.equal(many[0].text.length, MAX_CHECKLIST_TEXT);
  assert.equal(updateChecklist(many, { type: "add", text: "多一项" }), many);
});

test("清单数据损坏或存储权限被拒绝时不会让页面崩溃", () => {
  const denied = () => { throw new Error("blocked"); };
  assert.deepEqual(readChecklist(scope.key, denied), { items: [], available: false });
  assert.equal(writeChecklist(scope.key, [{ id: 1, text: "临时事项", done: false }], denied), false);
  const store = memoryStorage();
  store.setItem(scope.key, "{");
  assert.deepEqual(readChecklist(scope.key, () => store), { items: [], available: true });
  store.setItem(scope.key, JSON.stringify([{ id: 1, text: "有效事项", done: true }, { id: 1, text: "重复", done: false }, { id: 2, text: 3, done: false }]));
  assert.deepEqual(readChecklist(scope.key, () => store).items, [{ id: 1, text: "有效事项", done: true }]);
});

test("模板跨行程复用只保存文字，不复用完成状态，按账号隔离", () => {
  const store = memoryStorage(), storage = () => store;
  const start = [{id:1,text:"雨伞",done:true},{id:2,text:"证件",done:true}];
  assert.ok(writeChecklistTemplate(1,start,storage));
  assert.deepEqual(readChecklistTemplate(2,storage),[]);
  const template = readChecklistTemplate(1,storage)!;
  assert.deepEqual(template,["雨伞","证件"]);
  const nextTrip = [{id:1,text:"雨伞",done:true}];
  const imported = planChecklistTemplate(nextTrip,template);
  assert.deepEqual(imported.additions,["证件"]);
  assert.deepEqual(imported.next,[{id:1,text:"雨伞",done:true},{id:2,text:"证件",done:false}]);
  assert.equal(planChecklistTemplate(imported.next,template).next,imported.next);
  assert.equal(start[1].done,true);
});

test("模板去重、容量限制以及损坏和写入失败", () => {
  const store = memoryStorage(), storage = () => store;
  const almostFull = Array.from({length:49},(_,i)=>({id:i+1,text:`事项 ${i+1}`,done:false}));
  const preview = planChecklistTemplate(almostFull,["证件","证件","备用衣物"]);
  assert.deepEqual(preview.additions,["证件"]);
  assert.equal(preview.overflow,1);
  assert.equal(preview.next.length,MAX_CHECKLIST_ITEMS);
  store.setItem("tw_checklist_template_v1:1",'{"bad":true}');
  assert.equal(readChecklistTemplate(1,storage),null);
  assert.equal(writeChecklistTemplate(1,almostFull,()=>{throw Error("quota");}),false);
});
