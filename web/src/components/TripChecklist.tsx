import { useId, useState } from "react";
import {
  MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT, planChecklistTemplate, readChecklist, readChecklistTemplate,
  updateChecklist, writeChecklist, writeChecklistTemplate,
  type ChecklistScope, type ChecklistItem,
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
      <ChecklistTemplate scope={scope} items={items} onApplied={items => setState({ items, available: true })} />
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

function ChecklistTemplate({ scope, items, onApplied }: {
  scope: ChecklistScope; items: ChecklistItem[]; onApplied: (items: ChecklistItem[]) => void;
}) {
  const [template, setTemplate] = useState(() => readChecklistTemplate(scope.userId));
  const [preview, setPreview] = useState<"save" | "apply" | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const merge = template && planChecklistTemplate(items, template);

  function open(mode: "save" | "apply" | null) {
    setNotice("");
    setError("");
    setPreview(mode);
  }

  function save() {
    if (!writeChecklistTemplate(scope.userId, items)) {
      setError("未能保存模板。请检查浏览器存储后重试。");
      return;
    }
    setTemplate(readChecklistTemplate(scope.userId));
    open(null);
    setNotice("已保存为模板，其他行程也能使用。");
  }

  function apply() {
    if (!merge?.additions.length) return;
    if (!writeChecklist(scope.key, merge.next)) {
      setError("没有写入清单，原有事项保留。请检查浏览器存储后重试。");
      return;
    }
    onApplied(merge.next);
    open(null);
    setNotice(`已新增 ${merge.additions.length} 项${merge.overflow ? `，另有 ${merge.overflow} 项因清单已满未加入` : ""}。`);
  }

  return <details>
    <summary>复用清单模板</summary>
    <p className="trip-checklist-note">每个账号可在当前浏览器保存一份模板，只保存事项文字，不保存勾选进度。</p>
    {template === null ? <p role="alert">无法读取模板，暂不覆盖。</p> : <>
      <p>{template.length ? `已存模板：${template.length} 项` : "还没有模板，可以用这趟行程的事项创建。"}</p>
      <button type="button" className="btn-ghost" disabled={!items.length}
        onClick={() => open("save")}>将当前清单存为模板</button>{" "}
      <button type="button" className="btn-ghost" disabled={!template.length}
        onClick={() => open("apply")}>从模板添加事项</button>
      {preview === "save" && <>
        <p>{template.length ? "确认用当前清单替换已存模板？原有行程清单不会改动。" : "确认保存当前清单的事项文字？"}</p>
        <button type="button" className="btn-ghost" disabled={!items.length} onClick={save}>确认保存模板</button>
      </>}
      {preview === "apply" && merge && <>
        <p>{merge.additions.length ? "新增事项默认未勾选，原有事项和进度不变。" :
          merge.overflow ? "当前清单已满，无法添加。" : "当前清单已经包含模板里的所有事项。"}</p>
        {merge.additions.length > 0 && <ul>{merge.additions.map(text => <li key={text}>{text}</li>)}</ul>}
        {merge.overflow > 0 && <p>有 {merge.overflow} 项因容量限制不会加入。</p>}
        <button type="button" className="btn-ghost" disabled={!merge.additions.length} onClick={apply}>
          确认添加 {merge.additions.length} 项
        </button>
      </>}
      {preview && <button type="button" className="btn-ghost" onClick={() => open(null)}>取消</button>}
    </>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
