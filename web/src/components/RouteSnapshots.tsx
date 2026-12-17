import { useState } from "react";
import type { ItineraryView } from "../api";
import { makeSnapshot, readSnapshots, SNAPSHOT_LIMIT, writeSnapshots, type SnapshotVersion, type RouteSnapshot } from "../route-snapshots";
import ItineraryTimeline from "./ItineraryTimeline";

const versionName = (version: SnapshotVersion) =>
  version === "manual" ? "手动行程" : version === "revised" ? "已核验重规划" : "原行程";

function snapshotLabel(record: RouteSnapshot): string {
  if (record.version !== "manual") return record.itinerary.label + " · " + versionName(record.version);
  const stops = record.itinerary.items;
  const first = stops[0].poi;
  const last = stops[stops.length - 1].poi;
  const date = record.dates ? [record.dates.start, record.dates.end].filter((x, i, dates) => i === 0 || x !== dates[0]).join(" 至 ") : "未指定日期";
  return `手动行程 · ${first}${stops.length > 1 ? " → " + last : ""} · ${stops.length} 站 · ${date}`;
}

export default function RouteSnapshots({ userId, itinerary, version, manualDates }: {
  userId: number; itinerary: ItineraryView | null; version: SnapshotVersion | null;
  manualDates?: { start: string; end: string };
}) {
  const [records, setRecords] = useState(() => readSnapshots(userId));
  const [selected, setSelected] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const active = records?.find(record => record.id === selected);
  const persist = (next: NonNullable<typeof records>, success: string) => {
    setMessage("");
    if (!writeSnapshots(userId, next)) {
      setError("浏览器未能保存，原有记录没有改动。可重试。");
      return false;
    }
    setRecords(next);
    setError("");
    setMessage(success);
    return true;
  };
  return <section className="glass trip-checklist" aria-label="已保存行程">
    <h3>已保存行程</h3>
    <p className="trip-checklist-note">在这里回看 AI 或手动行程的只读时间线，不会替换草稿。仅按账号存于当前浏览器，不同步或分享，不包含清单、支出和城际交通估算。</p>
    {records === null ? <>
      <p role="alert">无法读取已保存的行程，暂不覆盖原记录。</p>
      <button type="button" className="btn-ghost" onClick={() => setRecords(readSnapshots(userId))}>重新读取</button>
    </> : <>
      {itinerary && version && itinerary.items.some(item => !item.is_backup) ?
        <button type="button" className="btn-ghost" disabled={records.length >= SNAPSHOT_LIMIT} onClick={() => {
          const entry = makeSnapshot(itinerary, version, new Date().toISOString(), records, manualDates);
          if (!entry) { setMessage(""); setError("这个行程无法保存为快照。"); return; }
          persist([entry, ...records], "已保存" + versionName(version) + "。");
        }}>{version === "manual" ? "保存当前手动行程" : "保存当前版本：" + versionName(version)}</button> :
        <p>{version === "manual" ? "点「应用为行程」后，即可保存当前手动行程。" : "生成可用行程后，可保存当前选择的版本。"}</p>}
      {records.length >= SNAPSHOT_LIMIT && <p>最多保存 10 份，删除旧记录后可以再保存。</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {records.length ? <ul className="trip-checklist-items trip-expenses-items">{records.map(record => (
        <li key={record.id}>
          <span>{snapshotLabel(record)} · 保存于 {new Date(record.savedAt).toLocaleString()}</span>
          <button type="button" className="btn-ghost" aria-pressed={selected === record.id}
            onClick={() => setSelected(selected === record.id ? null : record.id)}>回看</button>
          <button type="button" className="btn-ghost" onClick={() => {
            if (persist(records.filter(x => x.id !== record.id), "已删除快照。") && selected === record.id) setSelected(null);
          }}>删除</button>
        </li>
      ))}</ul> : <p>还没有已保存的行程。</p>}
      {active && <ItineraryTimeline key={active.id} title={"只读：" + versionName(active.version)} itinerary={active.itinerary} />}
    </>}
  </section>;
}
