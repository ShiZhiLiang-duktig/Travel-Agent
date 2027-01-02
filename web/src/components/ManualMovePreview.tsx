import { useEffect, useId, useState } from "react";
import type { ItineraryView, ManualStop, PoiSnapshot } from "../api";
import type { ChecklistScope } from "../trip-checklist";
import { readReservations, reservationKey, type Reservation } from "../trip-reservations";
import { effortDates, effortLimits } from "../manual-effort";
import { movableRoute, movePreview, sameMoveBookings } from "../manual-move";

type Preview = NonNullable<ReturnType<typeof movePreview>>;
type Metric = Preview["affected"][number]["before"]["walking"];
type BookingRow = Preview["affected"][number]["bookings"][number]["old"];

function metricText(metric: Metric, unit: string) {
  if (metric.state === "empty") return "无地点，不作判断";
  return (metric.known ? metric.total + " " + unit : "暂无可计入估算") + " / 上限 " + metric.limit + " " + unit +
    (metric.state === "over" ? "（已超上限）" : metric.state === "unknown" ? "（不能判断完整强度）" : "（已列估算未超上限）") +
    (metric.unknown ? "；未知 " + metric.unknown + " 项" : "");
}
function matchText(row: BookingRow) {
  if (!row.timed) return "时间未定，无法核对";
  if (!row.hits.length) return "未命中已列有效时段";
  return row.hits.map(({item}) => item.poi + (item.city ? "（" + item.city + "）" : "") + " " + item.start + "–" + item.end).join("、");
}
type Props = {
  scope: ChecklistScope | null; stops: ManualStop[]; applied: ItineraryView | null; contextKey: string;
  blocked: boolean; city: string; travelers: number; pois: PoiSnapshot[]; bookingRevision: number;
  onApply: (candidate: ManualStop[], contextKey: string, bookings: Reservation[]) => string;
};
export default function ManualMovePreview(p: Props) {
  const id = useId();
  const [stopId, setStopId] = useState("");
  const [to, setTo] = useState("");
  const [walking, setWalking] = useState("");
  const [stairs, setStairs] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [snapshot, setSnapshot] = useState<{fingerprint: string; bookings: Reservation[]; preview: Preview} | null>(null);
  const dates = p.scope ? effortDates(p.scope.start, p.scope.end) : [];
  const eligible = movableRoute(p.stops, dates.length);
  const ready = !!p.scope && eligible && !!p.applied && !p.blocked;
  const selected = p.stops.find(stop => stop.id === stopId);
  const fingerprint = JSON.stringify([p.contextKey, ready, p.bookingRevision, stopId, to, walking, stairs]);
  const current = snapshot?.fingerprint === fingerprint ? snapshot : null;
  useEffect(() => {
    if (snapshot && !current) { setSnapshot(null); setError("路线、日期、预约记录或输入已更改，请重新试排。"); }
  }, [snapshot, current]);
  // Same-tab writes are relayed via bookingRevision; cross-tab and focus recheck storage.
  useEffect(() => {
    if (!current || !p.scope) return;
    const scope = p.scope;
    function check() {
      if (!sameMoveBookings(current!.bookings, readReservations(scope))) {
        setSnapshot(null); setError("已保存预约已变化或无法读取，请重新试排。");
      }
    }
    function onStorage(event: StorageEvent) { if (event.key === null || event.key === reservationKey(scope)) check(); }
    window.addEventListener("storage", onStorage);
    window.addEventListener("focus", check);
    return () => { window.removeEventListener("storage", onStorage); window.removeEventListener("focus", check); };
  }, [current, p.scope]);
  function resetPreview() { setSnapshot(null); setError(""); setNotice(""); }
  return <section className="glass trip-checklist manual-effort manual-move" aria-label="移站试排">
    <h3>移站试排</h3>
    <p className="trip-checklist-note">把一个地点临时试排到另一日的末尾，对照变动前后两天的地点顺序、原始步行和台阶估算，以及已保存预约的时间点。试排和取消不会改草稿；确认应用不会移动或变更任何预约，也不会重写私人出行记录。</p>
    <p className="trip-checklist-note">仅本机计算：步行仍沿用原始草稿字段（改站后不重测路段），未知估算不作零。预约只核对估算停留时段，不代表实际冲突、可达性或准时到达。没有有效时段、时间未定或无效时段均需自行复核。</p>
    {dates.length < 2 ? <p>请选择有效的 2–7 天行程日期与目的地。</p> :
      !eligible ? <p>需要至少一个地点，且地点 ID 不重复、分天及顺序有效；请先修正已选路线。</p> :
      p.blocked ? <p>请先结束运行或处理当前提案。</p> :
      !p.applied ? <p>请先在已选路线点击「应用为行程」生成与当前草稿一致的手动行程。</p> : null}
    <form className="manual-effort-form" noValidate onSubmit={event => {
      event.preventDefault(); resetPreview();
      if (!ready || !p.scope || !p.applied) return;
      const limits = effortLimits(walking, stairs);
      if (!limits) { setError("请填写整数上限：步行 0–1440 分钟、台阶 0–100000 级。"); return; }
      const entries = readReservations(p.scope);
      if (!entries) { setError("已保存预约暂不可读；不能当作无预约，请恢复读取后重新试排。"); return; }
      const preview = movePreview(p.scope,p.stops,stopId,Number(to),limits,entries,p.applied,p.city,{travelers:p.travelers,pois:p.pois});
      if (!preview) { setError("请选择一个地点和不同的目标日期。"); return; }
      setSnapshot({fingerprint, bookings: entries, preview});
    }}>
      <label htmlFor={id+"-stop"}>试排地点</label>
      <select id={id+"-stop"} disabled={!ready} value={stopId} onChange={e=>{setStopId(e.target.value);setTo("");resetPreview();}}>
        <option value="">请选择地点</option>
        {eligible && p.stops.slice().sort((a,b)=>a.day-b.day || a.order-b.order).map(stop=>
          <option key={stop.id} value={stop.id}>第 {stop.day} 天 · {stop.name}{stop.city ? "（"+stop.city+"）" : ""}</option>)}
      </select>
      <label htmlFor={id+"-to"}>移至日期（末尾）</label>
      <select id={id+"-to"} disabled={!ready || !selected} value={to} onChange={e=>{setTo(e.target.value);resetPreview();}}>
        <option value="">请选择目标日期</option>
        {dates.map((date,index)=>selected?.day===index+1?null:<option key={date} value={index+1}>第 {index+1} 天 · {date}</option>)}
      </select>
      <label htmlFor={id+"-walking"}>试排每日步行上限（分钟）</label>
      <input id={id+"-walking"} inputMode="numeric" maxLength={6} value={walking} onChange={e=>{setWalking(e.target.value);resetPreview();}} />
      <label htmlFor={id+"-stairs"}>试排每日累计台阶上限（级）</label>
      <input id={id+"-stairs"} inputMode="numeric" maxLength={6} value={stairs} onChange={e=>{setStairs(e.target.value);resetPreview();}} />
      <div className="reservation-actions">
        <button type="submit" className="btn-ghost" disabled={!ready}>生成试排 / 重新试排</button>
        <button type="button" className="btn-ghost" onClick={()=>{resetPreview();setNotice("已取消试排，未修改草稿或预约。");}}>取消试排</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {current && <div aria-label="移站试排结果">
      <p role="status">以下为未应用的临时方案；仅展示受影响的两天。预约事项保留原日期和时间。</p>
      {current.preview.affected.map(day=><section className="effort-day" key={day.date} aria-label={"试排第 "+day.day+" 天"}>
        <h4>第 {day.day} 天 · {day.date}</h4>
        <p><strong>原顺序：</strong>{day.before.contributions.map(c=>c.stop.name).join(" → ") || "无地点"}</p>
        <p><strong>试排顺序：</strong>{day.after.contributions.map(c=>c.stop.name).join(" → ") || "无地点"}</p>
        <p>步行：{metricText(day.before.walking,"分钟")} → {metricText(day.after.walking,"分钟")}</p>
        <p>台阶：{metricText(day.before.stairs,"级")} → {metricText(day.after.stairs,"级")}</p>
        {!!(day.oldReview.invalid.length || day.newReview.invalid.length) && <p role="status">无效停留时段：原 {day.oldReview.invalid.length} 项，试排 {day.newReview.invalid.length} 项，无法核对这些时段。</p>}
        {(!day.oldReview.visits.length || !day.newReview.visits.length) && <p>原行程或试排没有有效停留时段，请自行核对预约。</p>}
        <h5>同日已预约时间点</h5>
        {!!day.bookings.length ? <ul className="trip-checklist-items effort-items">
          {day.bookings.map(({old,current:next,changed})=><li key={old.reservation.id}>
            <strong>{old.reservation.title} · {old.reservation.time || "时间未定"}</strong>
            {old.reservation.place
              ? <span>已关联 {old.reservation.place.name}；试排仅比较时间，不判定关联景点。请应用后在预约核对中检查。</span>
              : <span>{changed ? "估算时段命中已变化，需复核" : "命中未变化"}：原 {matchText(old)} → 试排 {matchText(next)}</span>}
          </li>)}
        </ul> : <p>当天无已保存的已预约事项。</p>}
      </section>)}
      <button type="button" className="btn-run" onClick={()=>{
        if (!p.scope || !ready || !sameMoveBookings(current.bookings,readReservations(p.scope))) {
          setSnapshot(null);setError("预约记录已变化或无法读取，请重新试排。");return;
        }
        const failure=p.onApply(current.preview.candidate,p.contextKey,current.bookings);
        if (failure) {setError(failure);return;}
        resetPreview();setStopId("");setTo("");setNotice("已保存到手动草稿，预约未修改。请重新「应用为行程」生成新行程。");
      }}>确认应用到手动草稿</button>
    </div>}
  </section>;
}
