import { useId, useState } from "react";
import ExpenseSettlement from "./ExpenseSettlement";
import type { ChecklistScope } from "../trip-checklist";
import { expenseCents, expenseKey, expenseYuan, MAX_EXPENSES, readExpenses, writeExpenses, type Expense } from "../trip-expenses";

export default function TripExpenses({ scope }: { scope: ChecklistScope | null }) {
  return (
    <section className="glass trip-checklist" aria-label="实际支出账本">
      <h3>实际支出账本</h3>
      {scope ? <Ledger key={scope.key} scope={scope} /> : <p>选好目的地和日期后可记账。</p>}
    </section>
  );
}

function Ledger({ scope }: { scope: ChecklistScope }) {
  const key = expenseKey(scope);
  const [entries, setEntries] = useState(() => readExpenses(key));
  const [revision, setRevision] = useState(0);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const id = useId();

  function clearDraft() {
    setTitle("");
    setAmount("");
    setEditing(null);
    setError("");
  }

  function save(next: Expense[]) {
    if (!writeExpenses(key, next)) {
      setError("浏览器未能保存，账本未更改。可重试。");
      return false;
    }
    setError("");
    setEntries(next);
    setRevision(value => value + 1);
    return true;
  }

  return <>
    <p>记账范围：{scope.cities.join("、")} · {scope.start} 至 {scope.end}</p>
    <p className="trip-checklist-note">同一账号、目的地和日期下的路线共用账本。仅保存在当前浏览器，不同步、不分享、不导出。实际支出和预算估算分别计算。</p>
    {entries === null ? <>
      <p role="alert">暂时无法读取账本。为避免覆盖原记录，记账已暂停。</p>
      <button type="button" className="btn-ghost" onClick={() => setEntries(readExpenses(key))}>重新读取</button>
    </> : <>
      <p role="status">实际支出合计：¥{expenseYuan(entries.reduce((sum, entry) => sum + entry.cents, 0))}</p>
      {error && <p role="alert">{error}</p>}
      <form className="trip-checklist-add" onSubmit={event => {
        event.preventDefault();
        const cents = expenseCents(amount);
        if (!title.trim() || cents === null) {
          setError("请输入名称和正数金额（整数最多六位，小数最多两位）。");
          return;
        }
        if (editing === null && entries.length >= MAX_EXPENSES) {
          setError("每个行程范围最多记录 100 笔支出。");
          return;
        }
        const expense = { title: title.trim(), cents };
        const next = editing === null ? [...entries, expense] :
          entries.map((old, index) => index === editing ? expense : old);
        if (save(next)) clearDraft();
      }}>
        <label htmlFor={id + "-title"}>支出名称</label>
        <input id={id + "-title"} maxLength={80} value={title} onChange={e => setTitle(e.target.value)} />
        <label htmlFor={id + "-amount"}>人民币金额（元）</label>
        <input id={id + "-amount"} inputMode="decimal" maxLength={9} value={amount} onChange={e => setAmount(e.target.value)} />
        <button type="submit" className="btn-ghost">{editing === null ? "记录支出" : "保存修改"}</button>
        {editing !== null && <button type="button" className="btn-ghost" onClick={clearDraft}>取消编辑</button>}
      </form>
      {entries.length ? <ul className="trip-checklist-items trip-expenses-items">{entries.map((entry, index) => (
        <li key={index}>
          <span>{entry.title} · ¥{expenseYuan(entry.cents)}</span>
          <button type="button" className="btn-ghost" aria-label={"编辑：" + entry.title} disabled={editing !== null}
            onClick={() => { setEditing(index); setTitle(entry.title); setAmount(expenseYuan(entry.cents)); setError(""); }}>编辑</button>
          <button type="button" className="btn-ghost" aria-label={"删除：" + entry.title} disabled={editing !== null}
            onClick={() => save(entries.filter((_, i) => index !== i))}>删除</button>
        </li>
      ))}</ul> : <p>还没有记录支出。</p>}
      <ExpenseSettlement key={revision} entries={entries} />
    </>}
  </>;
}
