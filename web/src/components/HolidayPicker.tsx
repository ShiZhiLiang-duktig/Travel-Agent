import { useId, useState } from "react";
import {
  HOLIDAYS, HOLIDAY_SOURCE, HOLIDAY_YEAR, HOLIDAY_MAX_TRIP_DAYS,
  holidayAvailableDates, holidayApplyError, holidayDays, holidayDraft,
  type HolidaySelection,
} from "../holiday-calendar";

interface Props {
  today: string;
  startDate: string;
  endDate: string;
  placedDays: readonly number[];
  blocked: boolean;
  hasResult: boolean;
  /** Returns an error string on failed commit, preserving preview and existing draft. */
  onApply: (selection: HolidaySelection) => string;
}

export default function HolidayPicker(p: Props) {
  const id = useId();
  const [draft, setDraft] = useState<HolidaySelection | null>(null);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const holiday = HOLIDAYS.find(h => h.id === draft?.holidayId);
  const dates = holiday ? holidayAvailableDates(holiday, p.today) : [];
  const n = draft ? holidayDays(draft.start, draft.end) : 0;
  const validation = draft ? holidayApplyError(draft, p.today, p.placedDays) : "";
  const unchanged = draft?.start === p.startDate && draft?.end === p.endDate;
  const canApply = !!draft && !validation && !unchanged && !p.blocked;
  return <details className="holiday-picker">
    <summary>按 {HOLIDAY_YEAR} 年节假日选日期</summary>
    <p className="holiday-note">中国大陆公开放假调休安排（静态数据，通知日期 2026-11-05）。<a href={HOLIDAY_SOURCE} target="_blank" rel="noopener noreferrer">查看官方通知</a>。不代表个人、单位或学校实际休假，不提供客流、票价或可订票保证。</p>
    <p className="holiday-note">仅收录 {HOLIDAY_YEAR} 年；其他年份请使用上方日期选择器。日期已过的假期不可应用。</p>
    <label htmlFor={id + "-holiday"}>选择假期预览</label>
    <select id={id + "-holiday"} value={draft?.holidayId ?? ""} onChange={event => {
      const next = HOLIDAYS.find(h => h.id === event.target.value);
      setDraft(next ? holidayDraft(next, p.today) : null);
      setNotice(""); setError("");
    }}>
      <option value="">请选择假期</option>
      {HOLIDAYS.map(h => <option key={h.id} value={h.id} disabled={!holidayAvailableDates(h, p.today).length}>
        {h.name} · {h.start.slice(5)} 至 {h.end.slice(5)}（{holidayDays(h.start, h.end)} 天）
      </option>)}
    </select>
    {!HOLIDAYS.some(h => holidayAvailableDates(h, p.today).length) && <p role="status">已收录假期全部结束，请手动选择其他日期。</p>}
    {draft && holiday && <div className="holiday-preview">
      <p><b>{holiday.name}</b>：{holiday.start} 至 {holiday.end}，共 {holidayDays(holiday.start, holiday.end)} 天。</p>
      <p>{holiday.workdays.length ? "通知中的调休上班日：" + holiday.workdays.join("、") : "通知未列出本假期调休上班日。"}</p>
      {holidayDays(holiday.start, holiday.end) > HOLIDAY_MAX_TRIP_DAYS && <p>该假期超过单次行程的 7 天上限，请手动选择出发及结束日期，不会自动截取。</p>}
      {dates.length > 0 && dates[0] !== holiday.start && <p>假期已开始，请手动选择剩余日期。</p>}
      <div className="holiday-date-fields">
        <label htmlFor={id + "-start"}>预览出发日期
          <select id={id + "-start"} value={draft.start} onChange={event => {
            setDraft({ ...draft, start: event.target.value, end: "" }); setError("");
          }}>
            <option value="">请选择日期</option>
            {dates.map(date => <option key={date} value={date}>{date}</option>)}
          </select>
        </label>
        <label htmlFor={id + "-end"}>预览结束日期
          <select id={id + "-end"} value={draft.end} disabled={!draft.start} onChange={event => {
            setDraft({ ...draft, end: event.target.value }); setError("");
          }}>
            <option value="">请选择日期</option>
            {dates.filter(date => date >= draft.start && holidayDays(draft.start, date) <= HOLIDAY_MAX_TRIP_DAYS).map(date =>
              <option key={date} value={date}>{date}</option>)}
          </select>
        </label>
      </div>
      <p>当前日期：{p.startDate && p.endDate ? p.startDate + " 至 " + p.endDate : "未选完整日期"}。</p>
      {n > 0 && <p>拟使用：{draft.start} 至 {draft.end}（{n} 天）。</p>}
      <p className="holiday-note">确认前不改变草稿。确认后保留城市、偏好和手动选点，日期范围关联的清单、账本、日记和预约事项会切换至对应范围，旧记录及已保存行程不会删除。</p>
      {p.hasResult && !unchanged && <p role="status">确认更改日期会清除本次未保存的生成结果（含重规划、指标或手动行程卡），需要重新生成/应用；可先保存所需行程。</p>}
      {p.blocked && <p role="status">规划运行中或有待处理提案，暂不能更改日期。</p>}
      {validation && <p role="status">{validation}</p>}
      {unchanged && <p role="status">已经使用此日期范围，无需重新应用。</p>}
      {error && <p role="alert">{error}</p>}
      <div className="holiday-actions">
        <button type="button" className="btn-ghost" disabled={!canApply} onClick={() => {
          if (!canApply) return;
          const failure = p.onApply(draft);
          if (failure) { setError(failure); return; }
          setNotice("已保存日期 " + draft.start + " 至 " + draft.end + "。");
          setDraft(null); setError("");
        }}>确认使用该日期</button>
        <button type="button" className="btn-ghost" onClick={() => { setDraft(null); setError(""); setNotice(""); }}>取消预览</button>
      </div>
    </div>}
    {notice && <p role="status">{notice}</p>}
  </details>;
}
