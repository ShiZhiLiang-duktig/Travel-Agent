import { useEffect, useId, useState } from "react";
import type { ManualStop } from "../api";
import { checkManualEffort, effortDates, effortFingerprint, effortLimits, MAX_DAILY_STAIRS, MAX_DAILY_WALKING } from "../manual-effort";

type Report = ReturnType<typeof checkManualEffort>;
type Metric = Report["days"][number]["walking"];
type Estimate = Report["days"][number]["contributions"][number]["walking"];

function metricText(metric: Metric, unit: string) {
  if (metric.state === "empty") return "当天未安排地点，不作判断";
  const count = metric.known ? "已列估算合计 " + metric.total + " " + unit : "暂无可计入估算";
  const base = count + " / 自设上限 " + metric.limit + " " + unit;
  const unknown = metric.unknown ? "；另有 " + metric.unknown + " 项未知" : "";
  if (metric.state === "over") return base + "，已超 " + (metric.total - metric.limit) + " " + unit + unknown;
  return base + (metric.state === "unknown" ? unknown + "，无法判断完整当日强度" : "，已列估算未超上限");
}

function estimateText(estimate: Estimate, unit: string) {
  if (estimate.value !== null) return estimate.value + " " + unit + "（草稿估算）";
  if (estimate.reason === "online") return "未知（在线默认值，不计入）";
  if (estimate.reason === "zero") return "未知（零值可能是默认占位，不计入）";
  return "未知（缺失或无效，不计入）";
}

export default function ManualEffortCheck({ stops, start, end }: { stops: ManualStop[]; start: string; end: string }) {
  const id = useId();
  const [walking, setWalking] = useState("");
  const [stairs, setStairs] = useState("");
  const [error, setError] = useState("");
  const [result, setResult] = useState<{ fingerprint: string; report: Report } | null>(null);
  const [hasChecked, setHasChecked] = useState(false);
  const dates = effortDates(start, end);
  const fingerprint = effortFingerprint(stops, start, end, walking, stairs);
  const report = result?.fingerprint === fingerprint ? result.report : null;
  useEffect(() => {
    if (result && result.fingerprint !== fingerprint) setResult(null);
  }, [fingerprint, result]);

  return <section className="glass trip-checklist manual-effort" aria-label="家庭每日体力核对">
    <h3>家庭每日体力核对</h3>
    <p className="trip-checklist-note">根据你为同行家庭自设的每日步行、台阶累加上限核对当前手动路线。每个地点的原始步行估算表示上一站到该点的近似用量（包含已选首站字段）；台阶为该点估算，按每人而非全家人数累加。在线默认、零值、缺失和无效值不计入；不使用行程卡补值或路线服务。</p>
    <p className="trip-checklist-note">这只是对草稿中已有估算的试算，非真实路线测量、无障碍或医疗建议，也不保证可达或安全。不涉及实际交通、等待、上下坡、休息或景点内额外步行，不会自动改路线。上限和结果仅本次试算，不保存、不分享。</p>
    {!dates.length && <p>请先选择 1–7 天有效的出发和结束日期。</p>}
    {!stops.length && <p>当前没有手动选点。请先加入地点并分配日期。</p>}
    <form className="manual-effort-form" noValidate onSubmit={event => {
      event.preventDefault();
      const limits = effortLimits(walking, stairs);
      if (!limits) { setError("请填写有效整数：每日步行 0–" + MAX_DAILY_WALKING + " 分钟、每日台阶 0–" + MAX_DAILY_STAIRS + " 级。"); return; }
      if (!dates.length || !stops.length) return;
      setResult({ fingerprint, report: checkManualEffort(stops, dates, limits) }); setHasChecked(true); setError("");
    }}>
      <label htmlFor={id + "-walking"}>每日步行上限（分钟）</label>
      <input id={id + "-walking"} inputMode="numeric" value={walking} maxLength={6} placeholder="自行填写"
        onChange={event => { setWalking(event.target.value); setError(""); }} />
      <label htmlFor={id + "-stairs"}>每日累计台阶上限（级）</label>
      <input id={id + "-stairs"} inputMode="numeric" value={stairs} maxLength={6} placeholder="自行填写"
        onChange={event => { setStairs(event.target.value); setError(""); }} />
      <div className="reservation-actions">
        <button type="submit" className="btn-ghost" disabled={!dates.length || !stops.length}>核对当前路线</button>
        <button type="button" className="btn-ghost" onClick={() => {
          const route = document.getElementById("manual-route-editor");
          route?.scrollIntoView({ block: "start" }); route?.focus({ preventScroll: true });
        }}>返回已选路线调整</button>
        <button type="button" className="btn-ghost" onClick={() => {
          setWalking(""); setStairs(""); setResult(null); setHasChecked(false); setError("");
        }}>清空试算</button>
      </div>
    </form>
    {error && <p role="alert">{error}</p>}
    {hasChecked && !report && <p role="status">路线、日期或上限已更改，请重新核对；不显示旧结果。</p>}
    {report && <div aria-label="体力核对结果">
      <p role="status">已列估算超出自设上限的日期：{report.days.filter(day => day.walking.state === "over" || day.stairs.state === "over").length} 天。有未知估算的日期：{report.days.filter(day => day.walking.unknown || day.stairs.unknown).length} 天。</p>
      {!!report.unassigned.length && <p role="alert">另有 {report.unassigned.length} 个地点的分天无效，未计入任何一天：{report.unassigned.map(stop => stop.name).join("、")}。请在已选路线中重新分天或调整日期后再核对。</p>}
      {report.days.map(day => <section key={day.date} className="effort-day" aria-label={"第 " + day.day + " 天体力核对"}>
        <h4>第 {day.day} 天 · {day.date}</h4>
        <p className={day.walking.state === "over" ? "effort-over" : undefined}>步行：{metricText(day.walking, "分钟")}</p>
        <p className={day.stairs.state === "over" ? "effort-over" : undefined}>台阶：{metricText(day.stairs, "级")}</p>
        {day.contributions.length ? <ul className="trip-checklist-items effort-items">
          {day.contributions.map(({ stop, walking, stairs }, i) => <li key={i}>
            <strong>{stop.name}{stop.city ? "（" + stop.city + "）" : ""}</strong>
            <span>步行 {estimateText(walking, "分钟")} · 台阶 {estimateText(stairs, "级")}</span>
          </li>)}
        </ul> : <p>当天没有地点。</p>}
      </section>)}
    </div>}
  </section>;
}
