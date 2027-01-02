import { useId, useState } from "react";
import type { ManualVisit } from "../route-utils";
import type { ItineraryView } from "../api";
import ReservationReview from "./ReservationReview";
import type { ChecklistScope } from "../trip-checklist";
import {
  orderedReservations, readReservations, reservationLabels, reservationStates, RESERVATION_LIMIT,
  RESERVATION_TITLE_LIMIT, updateReservation, saveReservationChange, type Reservation, type ReservationDraft,
  type ReservationState, type ReservationChoice, type ReservationPlace, sameReservationPlace, canSaveReservationPlace,
} from "../trip-reservations";

type LinkProps = { choices?: ReservationChoice[]; visits?: ManualVisit[] | null };
export default function TripReservations({ scope, manualReview, choices, visits, onSavedChange }: {
  scope: ChecklistScope | null; manualReview?: ItineraryView | null; onSavedChange?: () => void;
} & LinkProps) {
  return <section className="glass trip-checklist trip-reservations" aria-label="旅行预约事项">
    <h3>旅行预约事项</h3>
    {scope ? <Planner key={scope.key} scope={scope} manualReview={manualReview} choices={choices} visits={visits} onSavedChange={onSavedChange} /> : <p>选好目的地和日期后，可登记景点、酒店、车次或餐厅的预约计划。</p>}
  </section>;
}

const blank = (scope: ChecklistScope): ReservationDraft => ({ title: "", date: scope.start, time: "", state: "pending" });

function Planner({ scope, manualReview, choices = [], visits, onSavedChange }: {
  scope: ChecklistScope; manualReview?: ItineraryView | null; onSavedChange?: () => void;
} & LinkProps) {
  const [entries, setEntries] = useState(() => readReservations(scope));
  const [draft, setDraft] = useState(() => blank(scope));
  const [editing, setEditing] = useState<number | null>(null);
  const [pendingOnly, setPendingOnly] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [conflict, setConflict] = useState(false);
  const id = useId();

  function clearDraft() { setDraft(blank(scope)); setEditing(null); setError(""); }
  function save(next: Reservation[]) {
    setMessage("");
    const result = entries === null ? "changed" : saveReservationChange(scope, entries, next);
    if (result !== "saved") {
      setConflict(result === "changed");
      setError(result === "changed"
        ? "本机记录已变化或暂不可读，未覆盖原记录，当前输入也保留。可重试；如记录已被修改，请重新读取。"
        : "浏览器未能保存，原记录和当前输入都保留，可重试。");
      return false;
    }
    setConflict(false); setEntries(next); setError(""); onSavedChange?.();
    return true;
  }

  const canEdit = editing === null && draft.title === "" && draft.date === scope.start && draft.time === "" && draft.state === "pending" && !draft.place;
  function edit(item: Reservation, focus = false) {
    if (!canEdit) return;
    setEditing(item.id); setDraft({ title: item.title, date: item.date, time: item.time, state: item.state, place: item.place }); setError(""); setMessage("");
    if (focus) document.getElementById(id + "-title")?.focus();
  }
  function refresh() {
    if (!canEdit) return;
    const fresh = readReservations(scope);
    setEntries(fresh); setConflict(false); setError(""); setMessage("");
  }
  const visible = orderedReservations(entries ?? [], pendingOnly);
  const placeToken = (place: ReservationPlace) => JSON.stringify([place.id, place.name, place.city]);
  const missingChoice = draft.place && !choices.some(p => sameReservationPlace(p, draft.place));
  const showLinks = choices.length > 0 || !!draft.place || !!entries?.some(item => item.place) || manualReview !== undefined;
  return <>
    <p>{scope.cities.join("、")} · {scope.start} 至 {scope.end}</p>
    <p className="trip-checklist-note">状态由你手动登记，未经商家核验，不会实际预约、取消或付款。仅保存在当前账号的当前浏览器，不同步、不分享、不导出。请勿输入证件、支付信息或预约验证码。切换账号、目的地或日期前请先保存输入。</p>
    {entries === null ? <>
      <p role="alert">暂时无法读取预约事项，为避免覆盖原记录，已暂停修改。</p>
      <button type="button" className="btn-ghost" onClick={() => setEntries(readReservations(scope))}>重新读取</button>
    </> : <>
      <p>待预约 {entries.filter(item => item.state === "pending").length} 项 · 已预约 {entries.filter(item => item.state === "booked").length} 项 · 已取消 {entries.filter(item => item.state === "cancelled").length} 项</p>
      <form className="reservation-form" onSubmit={event => {
        event.preventDefault(); setMessage("");
        const previous = entries.find(item => item.id === editing)?.place;
        if (!canSaveReservationPlace(draft.place, previous, choices)) {
          setError("所选关联景点不在当前有效路线中，请重新选择或取消关联。当前输入保留。");
          return;
        }
        const next = updateReservation(scope, entries, draft, editing);
        if (!next) {
          setError(editing === null && entries.length >= RESERVATION_LIMIT
            ? "每个行程最多登记 80 项预约事项。"
            : "请输入事项名称、行程日期范围内的有效日期和有效时间（可不填时间）。");
          return;
        }
        if (save(next)) { setMessage(editing === null ? "已登记预约事项。" : "已保存预约事项修改。"); clearDraft(); }
      }} noValidate>
        <label htmlFor={id + "-title"}>事项名称</label>
        <input id={id + "-title"} maxLength={RESERVATION_TITLE_LIMIT} placeholder="例如：博物馆门票" value={draft.title}
          onChange={e => setDraft(old => ({ ...old, title: e.target.value }))} />
        <label htmlFor={id + "-date"}>预约日期</label>
        <input id={id + "-date"} type="date" min={scope.start} max={scope.end} value={draft.date}
          onChange={e => setDraft(old => ({ ...old, date: e.target.value }))} />
        <label htmlFor={id + "-time"}>预约时间（可选）</label>
        <input id={id + "-time"} type="time" value={draft.time}
          onChange={e => setDraft(old => ({ ...old, time: e.target.value }))} />
        <label htmlFor={id + "-state"}>预约状态</label>
        <select id={id + "-state"} value={draft.state} onChange={e => setDraft(old => ({ ...old, state: e.target.value as ReservationState }))}>
          {reservationStates.map(state => <option key={state} value={state}>{reservationLabels[state]}</option>)}
        </select>
        {showLinks && <>
          <label htmlFor={id + "-place"}>关联景点（可选）</label>
          <select id={id + "-place"} value={draft.place ? placeToken(draft.place) : ""}
            onChange={e => {
              const p = choices.find(c => placeToken(c) === e.target.value);
              if (e.target.value === "" || p) setDraft(old => ({ ...old, place: p && {id:p.id,name:p.name,city:p.city} }));
            }}>
            <option value="">不关联（仅时间核对）</option>
            {missingChoice && <option value={placeToken(draft.place!)}>{draft.place!.name}（原关联，当前不可选）</option>}
            {choices.map(p => <option key={p.id} value={placeToken(p)}>第 {p.day} 天 · {p.name}（{p.city}，位置 {p.order + 1}）</option>)}
          </select>
          <p className="trip-checklist-note reservation-link-note">仅限本地数据手动路线；关联不更改真实预约或日期。{!choices.length && "当前无可关联景点，可保留原关联或取消。"}</p>
        </>}
        <div className="reservation-actions">
          <button type="submit" className="btn-ghost">{editing === null ? "登记预约事项" : "保存预约修改"}</button>
          <button type="button" className="btn-ghost" onClick={() => { clearDraft(); setMessage(""); }}>{editing === null ? "清空输入" : "取消编辑"}</button>
        </div>
      </form>
      {error && <p role="alert">{error}</p>}
      {conflict && <button type="button" className="btn-ghost" onClick={() => {
        const fresh = readReservations(scope);
        if (fresh === null) { setError("仍无法读取原记录，当前输入保留。"); return; }
        setEntries(fresh); clearDraft(); setConflict(false); setMessage("已重新读取，请重新选择要修改的记录。");
      }}>重新读取（放弃当前输入）</button>}
      {message && <p role="status">{message}</p>}
      <label><input type="checkbox" checked={pendingOnly} onChange={e => setPendingOnly(e.target.checked)} /> 仅看待预约</label>
      {visible.length ? <ul className="trip-checklist-items reservation-items">{visible.map(item => (
        <li key={item.id}>
          <div className="reservation-summary">
            <strong>{item.title}</strong>
            <span>{item.date} · {item.time || "时间未定"} · {reservationLabels[item.state]}</span>
            {item.place && <span>关联：{item.place.name}（{item.place.city}）</span>}
          </div>
          <div className="reservation-actions">
            <button type="button" className="btn-ghost" aria-label={"编辑预约：" + item.title} disabled={!canEdit}
              onClick={() => edit(item)}>编辑</button>
            <button type="button" className="btn-ghost" aria-label={"删除预约：" + item.title} disabled={editing !== null}
              onClick={() => { if (save(entries.filter(other => other.id !== item.id))) setMessage("已删除预约事项登记（不会取消真实预约）。"); }}>删除</button>
          </div>
        </li>
      ))}</ul> : <p>{entries.length ? "没有待预约事项。" : "还没有预约事项登记。"}</p>}
      {editing === null && !canEdit && <p>保存或清空当前输入后，再编辑已有事项。</p>}
      {manualReview !== undefined && <ReservationReview scope={scope} itinerary={manualReview} entries={entries} visits={visits}
        canEdit={canEdit} onEdit={item => edit(item, true)} onRefresh={refresh} />}
    </>}
  </>;
}
