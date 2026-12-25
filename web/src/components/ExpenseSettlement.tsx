import { useId, useState } from "react";
import { calculateSettlement, MAX_PARTICIPANTS } from "../expense-settlement";
import { expenseYuan, type Expense } from "../trip-expenses";

export default function ExpenseSettlement({ entries }: { entries: Expense[] }) {
  const [count, setCount] = useState(2);
  const [payers, setPayers] = useState<Record<number, number>>({});
  const [error, setError] = useState("");
  const [result, setResult] = useState<ReturnType<typeof calculateSettlement>>(null);
  const id = useId();
  const label = (i: number) => "旅伴 " + (i + 1);
  const money = (cents: number) => "¥" + expenseYuan(cents);
  const selected = Object.keys(payers).length;
  function update(next: Record<number, number>) {
    setPayers(next); setResult(null); setError("");
  }
  return <details className="trip-checklist">
    <summary>旅行费用 AA 结算试算</summary>
    <p>选出共同支出并指定实际垫付人，所有旅伴平均承担。试算不修改账本、不保存、不发起转账。账本变更后需重新选择。</p>
    {!entries.length ? <p>先记录实际支出，即可开始试算。</p> : <>
      <label htmlFor={id + "-count"}>总旅伴人数（含自己）</label>{" "}
      <select id={id + "-count"} value={count} onChange={event => {
        const next = Number(event.target.value);
        setCount(next);
        // Never silently assign a removed payer to a different person.
        update(Object.fromEntries(Object.entries(payers).filter(([, payer]) => payer < next)));
        if (Object.values(payers).some(payer => payer >= next)) setError("部分垫付人不在新人数范围内，对应支出已取消选择，请重新确认。");
      }}>{Array.from({length:MAX_PARTICIPANTS-1}, (_, i) => <option key={i+2} value={i+2}>{i+2} 人</option>)}</select>
      <form onSubmit={event => {
        event.preventDefault();
        const value = calculateSettlement(count, entries.flatMap((entry, i) =>
          Object.prototype.hasOwnProperty.call(payers, i) ? [{ cents:entry.cents, payer:payers[i] }] : []));
        setResult(value); setError(value ? "" : "请至少选择一笔共同支出并确认垫付人。");
      }}>
        <ul className="trip-checklist-items trip-expenses-items">{entries.map((entry, i) => <li key={i}>
          <label><input type="checkbox" checked={Object.prototype.hasOwnProperty.call(payers, i)} onChange={event => {
            const next = {...payers};
            if (event.target.checked) next[i] = -1; else delete next[i];
            update(next);
          }} /> <span>{entry.title} · {money(entry.cents)}</span></label>
          {Object.prototype.hasOwnProperty.call(payers, i) && <label>垫付人{" "}
            <select aria-label={`第 ${i+1} 笔支出垫付人`} value={payers[i]} onChange={event => update({...payers, [i]:Number(event.target.value)})}>
              <option value={-1}>请选择</option>
              {Array.from({length:count}, (_, member) => <option value={member} key={member}>{label(member)}</option>)}
            </select>
          </label>}
        </li>)}</ul>
        <button type="submit" className="btn-ghost">计算结算建议（已选 {selected} 笔）</button>{" "}
        <button type="button" className="btn-ghost" onClick={() => update({})}>清空选择</button>
      </form>
      {error && <p role="alert">{error}</p>}
      {result && <section aria-label="AA 结算结果">
        <p role="status">共同支出 {money(result.total)} · {count} 人均摊</p>
        <p>不足整分的余数由靠前编号的旅伴每人多承担一分。</p>
        <ul>{result.members.map((member, i) => <li key={i}>{label(i)}：已垫付 {money(member.paid)}，应承担 {money(member.share)}，
          {member.balance > 0 ? "应收 " + money(member.balance) : member.balance < 0 ? "应付 " + money(-member.balance) : "已平衡"}</li>)}</ul>
        <h4>建议结算</h4>
        {result.transfers.length ? <ul>{result.transfers.map(t => <li key={t.from + ":" + t.to}>{label(t.from)} → {label(t.to)}：{money(t.cents)}</li>)}</ul> : <p>所有旅伴均已平衡，无需转账。</p>}
      </section>}
    </>}
  </details>;
}
