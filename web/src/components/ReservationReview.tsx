import { useId, useState } from "react";
import type { ManualVisit } from "../route-utils";
import type { ItineraryView } from "../api";
import type { ChecklistScope } from "../trip-checklist";
import type { Reservation } from "../trip-reservations";
import { reviewDates, reviewReservationsForDay, reviewLinkedReservation } from "../reservation-review";

function linkedMessage(result: NonNullable<ReturnType<typeof reviewLinkedReservation>>) {
  switch (result.kind) {
    case "unavailable": return "关联景点暂无法准确核对，请应用有效的本地手动路线。";
    case "removed": return "原关联景点已不在路线；原预约不变，请自行核对。";
    case "moved": return "原关联景点已移至第 " + result.day + " 天；原预约日期不变，请自行核对。";
    case "untimed": return "预约时间未定，无法核对关联景点时段。";
    case "invalid": return "关联景点预计停留时段无效，无法核对。";
    case "inside": return "落在关联景点预计停留时段 " + result.item.start + "–" + result.item.end + " 内，仅供核对。";
    case "outside": return "不在关联景点预计停留时段 " + result.item.start + "–" + result.item.end + " 内，请自行核对。";
  }
}

export default function ReservationReview({ scope, itinerary, entries, visits, canEdit, onEdit, onRefresh }: {
  scope: ChecklistScope;
  itinerary: ItineraryView | null;
  entries: Reservation[];
  visits?: ManualVisit[] | null;
  canEdit: boolean;
  onEdit: (reservation: Reservation) => void;
  onRefresh: () => void;
}) {
  const [date, setDate] = useState(scope.start);
  const id = useId();
  const dates = reviewDates(scope);
  const review = itinerary && reviewReservationsForDay(scope, itinerary, date, entries, visits);
  return <section className="reservation-review" aria-label="出发前核对预约">
    <h4>出发前核对预约</h4>
    <p className="trip-checklist-note">仅对照当前手动行程显示的本地估算停留时间段和你标记为已预约的时间点。命中仅提示复核，不代表一定冲突；未命中也不代表可准时到达。待预约、已取消、备用项、步行及城际交通均不参与比对，不核验商家、通行时间或时区。已关联景点的预约按准确地点核对；未关联的仅比较时间。</p>
    <div className="reservation-actions">
      <button type="button" className="btn-ghost" onClick={() => {
        const route = document.getElementById("manual-route-editor");
        route?.scrollIntoView({ block: "start" }); route?.focus({ preventScroll: true });
      }}>前往已选路线</button>
      <button type="button" className="btn-ghost" disabled={!canEdit} onClick={onRefresh}>刷新已保存预约</button>
    </div>
    {!canEdit && <p className="trip-checklist-note">先保存或取消当前预约编辑，再刷新或编辑核对项。</p>}
    {!dates.length ? <p>请选择 1–7 天有效行程日期后再核对。</p> :
      !itinerary ? <p>请在已选路线点击「应用为行程」，为当前城市和日期重新生成手动行程后核对。</p> :
      <>
        <label htmlFor={id + "-date"}>核对日期</label>{" "}
        <select id={id + "-date"} value={date} onChange={e => setDate(e.target.value)}>
          {dates.map((day, index) => <option key={day} value={day}>第 {index + 1} 天 · {day}</option>)}
        </select>
        {review && <>
          <h5>当天行程停留时间</h5>
          {review.visits.length ? <ul>{review.visits.map(({ item }, i) =>
            <li key={i}>{item.start}–{item.end} · {item.poi}{item.city ? "（" + item.city + "）" : ""}</li>
          )}</ul> : <p>当天没有可核对的停留时段。</p>}
          {!!review.invalid.length && <p role="status">有 {review.invalid.length} 项停留时段无效，无法核对：{review.invalid.map(item => item.poi + "（" + item.start + "–" + item.end + "）").join("、")}。</p>}
          {!!review.backups && <p>已排除 {review.backups} 个备用项。</p>}
          <h5>当天已预约事项（手动登记）</h5>
          {review.rows.length ? <ul className="trip-checklist-items reservation-items">
            {review.rows.map(({ reservation, timed, hits, linked }) => <li key={reservation.id}>
              <div className="reservation-summary">
                <strong>{reservation.title} · {reservation.time || "时间未定"}</strong>
                <span>{linked ? linkedMessage(linked) : !timed ? "时间未定，无法核对。" : hits.length
                  ? "需复核：预约时间落在 " + hits.map(({ item }) => item.poi + " " + item.start + "–" + item.end).join("、") + " 停留时段内。"
                  : !review.visits.length ? "没有有效停留时段，无法核对。" : "未落入已列出的有效停留时段；仍需自行核对。"}</span>
              </div>
              <button type="button" className="btn-ghost" disabled={!canEdit}
                aria-label={"编辑核对预约：" + reservation.title} onClick={() => onEdit(reservation)}>编辑预约</button>
            </li>)}
          </ul> : <p>当天没有标记为已预约的事项。</p>}
        </>}
      </>}
  </section>;
}
