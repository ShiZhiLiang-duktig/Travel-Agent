import { useId, useState } from "react";
import type { ChecklistScope } from "../trip-checklist";
import { journalDayCount, journalKey, NOTE_LIMIT, readJournal, writeJournal } from "../trip-journal";

export default function TripJournal({ scope }: { scope: ChecklistScope | null }) {
  return <section className="glass trip-checklist" aria-label="旅行日记">
    <h3>旅行日记</h3>
    {scope ? <Editor key={scope.key} scope={scope} /> : <p>选好目的地和日期后，可按天记下旅途见闻。</p>}
  </section>;
}

function Editor({scope}: {scope: ChecklistScope}) {
  const key = journalKey(scope);
  const [notes, setNotes] = useState(() => readJournal(key));
  const [day, setDay] = useState(1);
  const [draft, setDraft] = useState(() => notes?.[1] ?? "");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const count = journalDayCount(scope);
  const saved = notes?.[day] ?? "";
  const dirty = draft !== saved;
  function persist(text: string) {
    if (!notes) return;
    const next = {...notes};
    if (text.trim()) next[day] = text.trim();
    else delete next[day];
    setMessage("");
    if (!writeJournal(key, next)) { setError("浏览器未能保存，原记录与当前输入都保留。"); return; }
    setNotes(next); setDraft(next[day] ?? ""); setError("");
    setMessage(text.trim() ? "已保存这天的日记。" : "已删除这天的日记。");
  }
  return <>
    <p>{scope.cities.join("、")} · {scope.start} 至 {scope.end}</p>
    <p>按账号和行程保存在当前浏览器，不同步，也不进入分享或导出。</p>
    {notes === null ? <><p role="alert">无法读取日记，暂不覆盖原记录。</p>
      <button type="button" onClick={() => { const next = readJournal(key); setNotes(next); setDraft(next?.[day] ?? ""); }}>重新读取</button>
    </> : <>
      <p>已记录 {Object.keys(notes).length} 天。</p>
      <label htmlFor={id + "-day"}>选择日记日期</label>{" "}
      <select id={id + "-day"} value={day} disabled={dirty} onChange={e => {
        const next = Number(e.target.value);
        setDay(next); setDraft(notes[next] ?? ""); setError(""); setMessage("");
      }}>{Array.from({length:count}, (_, i) => <option key={i + 1} value={i + 1}>第 {i + 1} 天{notes[i + 1] ? "（有记录）" : ""}</option>)}</select>
      {count === 60 && <p>最多可记录行程前 60 天。</p>}
      <form className="trip-checklist-add" onSubmit={e => {e.preventDefault(); if (draft.trim() && dirty) persist(draft);}}>
        <label htmlFor={id + "-note"}>这天的日记</label>
        <textarea id={id + "-note"} maxLength={NOTE_LIMIT} rows={4} value={draft} onChange={e => setDraft(e.target.value)} />
        <button type="submit" className="btn-ghost" disabled={!draft.trim() || !dirty}>保存日记</button>
        <button type="button" className="btn-ghost" disabled={!dirty} onClick={() => {setDraft(saved); setError("");}}>撤销未保存输入</button>
        <button type="button" className="btn-ghost" disabled={!saved || dirty} onClick={() => persist("")}>删除这天日记</button>
      </form>
      {dirty && <p>请先保存或撤销输入，再切换日期。</p>}
      {!saved && !dirty && <p>这天还没有日记。</p>}
    </>}
    {message && <p role="status">{message}</p>}{error && <p role="alert">{error}</p>}
  </>;
}
