import { useId, useState } from "react";
import {
  MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT, readChecklist, updateChecklist, writeChecklist,
  type ChecklistScope,
} from "../trip-checklist";

export default function TripChecklist({ scope }: { scope: ChecklistScope | null }) {
  return (
    <section className="glass trip-checklist" aria-label="出行准备清单">
      <h3>出行准备清单</h3>
      {scope ? <ChecklistEditor key={scope.key} scope={scope} /> : (
        <p>选好目的地和出行日期后，就可以建立清单。手动路线请先添加有城市信息的景点。</p>
      )}
    </section>
  );
}

function ChecklistEditor({ scope }: { scope: ChecklistScope }) {
  const [state, setState] = useState(() => readChecklist(scope.key));
  const [text, setText] = useState("");
  const inputId = useId();
  const { items, available } = state;
  const completed = items.filter((item) => item.done).length;
  const atLimit = items.length >= MAX_CHECKLIST_ITEMS;

  const apply = (action: Parameters<typeof updateChecklist>[1]) => {
    const next = updateChecklist(items, action);
    if (next === items) return;
    setState({ items: next, available: writeChecklist(scope.key, next) });
    if (action.type === "add") setText("");
  };

  return (
    <>
      <p>{scope.cities.join("、")} · {scope.start}{scope.start !== scope.end ? ` 至 ${scope.end}` : ""}</p>
      <p className="trip-checklist-note">清单仅保存在当前浏览器，按账号、目的地和日期分开，不同步也不会出现在分享链接里。</p>
      {!available && (
        <p className="trip-checklist-warning" role="alert">暂时无法保存到浏览器。刷新或切换行程可能丢失未保存的改动。</p>
      )}
      <form className="trip-checklist-add" onSubmit={(event) => {
        event.preventDefault();
        apply({ type: "add", text });
      }}>
        <label htmlFor={inputId}>新增准备事项</label>
        <input id={inputId} placeholder="例如：确认儿童票证件" maxLength={MAX_CHECKLIST_TEXT}
          value={text} onChange={(event) => setText(event.target.value)} />
        <button type="submit" className="btn-ghost" disabled={!text.trim() || atLimit}>添加事项</button>
      </form>
      <p role="status">已完成 {completed}/{items.length}{atLimit ? `，最多添加 ${MAX_CHECKLIST_ITEMS} 项` : ""}</p>
      {items.length ? (
        <ul className="trip-checklist-items">
          {items.map((item) => (
            <li key={item.id}>
              <label>
                <input type="checkbox" checked={item.done} onChange={() => apply({ type: "toggle", id: item.id })} />
                <span>{item.text}</span>
              </label>
              <button type="button" className="btn-ghost" aria-label={`删除事项：${item.text}`}
                onClick={() => apply({ type: "remove", id: item.id })}>删除</button>
            </li>
          ))}
        </ul>
      ) : (
        <p>还没有准备事项。可以先添加证件、门票或雨具等提醒。</p>
      )}
    </>
  );
}
