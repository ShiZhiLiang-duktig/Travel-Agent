import { test } from "node:test";
import assert from "node:assert/strict";
import { tripChecklistScope } from "../web/src/trip-checklist.ts";
import { expenseCents, expenseKey, expenseYuan, readExpenses, writeExpenses } from "../web/src/trip-expenses.ts";

test("expense amounts use integer cents; reject invalid RMB values", () => {
  assert.equal(expenseCents("0.01"), 1);
  assert.equal(expenseCents(" 19.9 "), 1990);
  assert.equal(expenseCents("999999.99"), 99_999_999);
  for (const value of ["", "0", "-1", "1e2", "1.001", "1000000", "10.", "NaN", "1,000"])
    assert.equal(expenseCents(value), null, value);
  assert.equal(expenseYuan(expenseCents("0.10")! + expenseCents("0.20")!), "0.30");
});

test("actual spending edits, deletes and reloads without touching the checklist or another trip window", () => {
  const scope = (id: number, cities = ["上海", "苏州"], end = "2026-12-16") =>
    tripChecklistScope(id, cities, "2026-12-15", end)!;
  const values = new Map<string, string>();
  const storage = () => ({ getItem: (key: string) => values.get(key) ?? null, setItem: values.set.bind(values) });
  const key = expenseKey(scope(1));
  assert.equal(key, expenseKey(scope(1, ["苏州", "上海"])));
  assert.notEqual(key, scope(1).key);
  assert.deepEqual(readExpenses(key, storage), []);
  const dinner = { title: "晚餐", cents: 8000 };
  assert.ok(writeExpenses(key, [dinner, { title: "车费", cents: 1990 }], storage));
  assert.equal(expenseYuan(readExpenses(key, storage)!.reduce((sum, x) => sum + x.cents, 0)), "99.90");
  assert.ok(writeExpenses(key, [dinner, { title: "车费", cents: 2010 }], storage));
  assert.equal(expenseYuan(readExpenses(key, storage)!.reduce((sum, x) => sum + x.cents, 0)), "100.10");
  assert.ok(writeExpenses(key, [dinner], storage));
  assert.deepEqual(readExpenses(key, storage), [dinner]);
  for (const separate of [scope(2), scope(1, ["苏州"]), scope(1, ["上海", "苏州"], "2026-12-17")])
    assert.deepEqual(readExpenses(expenseKey(separate), storage), []);
  assert.equal(values.has(scope(1).key), false);
});

test("unreadable or malformed ledgers are distinct from empty; storage failure is observable", () => {
  const denied = () => { throw new Error("storage disabled"); };
  assert.equal(readExpenses("key", denied), null);
  assert.equal(writeExpenses("key", [{ title: "车费", cents: 1990 }], denied), false);
  for (const raw of ["[", "null", '[{"title":"车费","cents":19.9}]']) {
    const storage = () => ({ getItem: () => raw, setItem: () => assert.fail() });
    assert.equal(readExpenses("key", storage), null);
  }
});
