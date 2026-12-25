import { useId, useState } from "react";
import { fetchShare, type ItineraryView } from "../api";
import { makeSharedSnapshot, parseShareLink, makeSnapshot, readSnapshots, SNAPSHOT_LIMIT, writeSnapshots, toggleSnapshotVisit, type SnapshotVersion, type RouteSnapshot } from "../route-snapshots";
import { sortItineraryItems } from "../route-utils";
import ItineraryTimeline from "./ItineraryTimeline";
import ReplanChangeReview from "./ReplanChangeReview";
import SharedStopPicker, { type SharedStopDraft } from "./SharedStopPicker";

const versionName = (version: SnapshotVersion) =>
  version === "shared" ? "共享行程（未核验）" : version === "manual" ? "手动行程" : version === "revised" ? "已核验重规划" : "原行程";

function snapshotLabel(record: RouteSnapshot): string {
  if (record.version !== "manual") return record.itinerary.label + " · " + versionName(record.version);
  const stops = record.itinerary.items;
  const first = stops[0].poi;
  const last = stops[stops.length - 1].poi;
  const date = record.dates ? [record.dates.start, record.dates.end].filter((x, i, dates) => i === 0 || x !== dates[0]).join(" 至 ") : "未指定日期";
  return `手动行程 · ${first}${stops.length > 1 ? " → " + last : ""} · ${stops.length} 站 · ${date}`;
}

function TripVisitProgress({ record, onToggle }: { record: RouteSnapshot; onToggle: (index: number) => void }) {
  const [day, setDay] = useState(1);
  const dayId = useId();
  const stops = sortItineraryItems(record.itinerary.items.map((stop, index) => ({...stop, index}))).filter(stop => stop.day === day);
  const visited = new Set(record.visited ?? []);
  const done = stops.filter(({index}) => visited.has(index)).length;
  const next = stops.find(({index}) => !visited.has(index));
  return <div className="saved-trip-progress">
    <h4>游览进度</h4>
    <p className="trip-checklist-note">手动选择行程日并标记到访，进度随此存档保存在当前浏览器；不修改路线、不定位。</p>
    <label htmlFor={dayId}>行程日</label>{" "}
    <select id={dayId} value={day} onChange={event => setDay(Number(event.target.value))}>
      {Array.from({length: record.itinerary.days}, (_, index) => <option key={index+1} value={index+1}>第 {index+1} 天</option>)}
    </select>
    <p role="status">当天已到访 {done}/{stops.length} 站 · 全程 {visited.size}/{record.itinerary.items.length} 站</p>
    {!stops.length ? <p>这一天没有安排地点。</p> : next
      ? <p>下一站：{next.poi}（计划 {next.start}）</p>
      : <p>当天安排的地点已全部到访。</p>}
    <ul className="trip-checklist-items trip-expenses-items">
      {stops.map(({index, ...stop}) => <li key={index}>
        <span>{stop.start}–{stop.end} · {stop.poi} · {visited.has(index) ? "已到访" : "待到访"}</span>
        <button type="button" className="btn-ghost" aria-label={(visited.has(index) ? "撤销到访：" : "标记到访：") + stop.poi + " " + stop.start}
          onClick={() => onToggle(index)}>{visited.has(index) ? "撤销到访" : "标记到访"}</button>
      </li>)}
    </ul>
  </div>;
}

export default function RouteSnapshots({ userId, itinerary, version, manualDates, sharedStopDraft }: {
  userId: number; itinerary: ItineraryView | null; version: SnapshotVersion | null;
  manualDates?: { start: string; end: string };
  sharedStopDraft?: SharedStopDraft;
}) {
  const [records, setRecords] = useState(() => readSnapshots(userId));
  const [selected, setSelected] = useState<string | null>(null);
  const [comparisonId, setComparisonId] = useState("");
  const comparisonSelectId = useId();
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [shareInput, setShareInput] = useState("");
  const [shareLoading, setShareLoading] = useState(false);
  const [sharePreview, setSharePreview] = useState<RouteSnapshot | null>(null);
  const [shareError, setShareError] = useState("");
  const shareInputId = useId();
  const loadSharedRoute = async () => {
    setSharePreview(null); setShareError("");
    const slug = parseShareLink(shareInput, location.origin);
    if (!slug) { setShareError("请输入当前途稳网站的有效分享链接。"); return; }
    setShareLoading(true);
    try {
      const data = await fetchShare(slug);
      const preview = makeSharedSnapshot(data, slug, new Date().toISOString(), []);
      if (!preview) { setShareError("分享的行程不完整或超出存档限制。"); return; }
      setSharePreview(preview);
    } catch { setShareError("无法读取分享，可能已失效或暂时不可用。请检查链接后重试。"); }
    finally { setShareLoading(false); }
  };
  const saveSharedRoute = () => {
    if (!sharePreview?.shareSlug) return;
    setShareError("");
    const fresh = readSnapshots(userId);
    if (!fresh) { setShareError("无法读取现有存档，未覆盖任何记录。请重试。"); return; }
    if (fresh.some(record => record.shareSlug === sharePreview.shareSlug)) {
      setRecords(fresh); setShareError("这条共享行程已保存，无需重复添加。"); return;
    }
    if (fresh.length >= SNAPSHOT_LIMIT) { setShareError("存档已满，请删除旧记录后再保存。"); return; }
    const record = makeSharedSnapshot({ slug: sharePreview.shareSlug, itinerary: sharePreview.itinerary }, sharePreview.shareSlug, new Date().toISOString(), fresh);
    if (!record) { setShareError("该共享行程无法保存。"); return; }
    if (!persist([record, ...fresh], "已保存共享行程（未核验）。")) return;
    setSelected(record.id); setComparisonId(""); setSharePreview(null); setShareInput("");
  };
  const active = records?.find(record => record.id === selected);
  const comparison = records?.find(record => record.id === comparisonId && record.id !== selected);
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
    <p className="trip-checklist-note">在这里回看 AI、手动或共享行程的只读时间线，不会替换草稿。仅按账号存于当前浏览器，不同步或分享，不包含清单、支出和城际交通估算。</p>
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
      <details className="trip-checklist-note">
        <summary>导入好友分享行程</summary>
        <p>粘贴途稳分享链接，预览后保存到当前账号的本机存档。该行程未经你的约束核验，不会替换草稿或重新分享。</p>
        <label htmlFor={shareInputId}>分享链接</label>{" "}
        <input id={shareInputId} value={shareInput} disabled={shareLoading} maxLength={2048}
          onChange={event => { setShareInput(event.target.value); setSharePreview(null); setShareError(""); }} />
        <button type="button" className="btn-ghost" disabled={shareLoading || !shareInput.trim()} onClick={() => void loadSharedRoute()}>预览分享</button>
        {shareLoading && <p role="status">正在读取分享…</p>}
        {shareError && <p role="alert">{shareError}</p>}
        {sharePreview && <>
          <ItineraryTimeline title="共享行程预览（未核验）" itinerary={sharePreview.itinerary} />
          <button type="button" className="btn-ghost" onClick={saveSharedRoute}>保存这份共享行程</button>
        </>}
      </details>
      {records.length >= SNAPSHOT_LIMIT && <p>最多保存 10 份，删除旧记录后可以再保存。</p>}
      {error && <p role="alert">{error}</p>}
      {message && <p role="status">{message}</p>}
      {records.length ? <ul className="trip-checklist-items trip-expenses-items">{records.map(record => (
        <li key={record.id}>
          <span>{snapshotLabel(record)} · 保存于 {new Date(record.savedAt).toLocaleString()}</span>
          <button type="button" className="btn-ghost" aria-pressed={selected === record.id}
            onClick={() => { setSelected(selected === record.id ? null : record.id); setComparisonId(""); }}>回看</button>
          <button type="button" className="btn-ghost" onClick={() => {
            if (!persist(records.filter(x => x.id !== record.id), "已删除快照。")) return;
            if (selected === record.id) setSelected(null);
            if (selected === record.id || comparisonId === record.id) setComparisonId("");
          }}>删除</button>
        </li>
      ))}</ul> : <p>还没有已保存的行程。</p>}
      {active && <>
        {active.version === "shared" && sharedStopDraft && <SharedStopPicker
          key={JSON.stringify([userId, active.id, sharedStopDraft.source, sharedStopDraft.cities, manualDates, sharedStopDraft.days])}
          record={active} userId={userId} draft={sharedStopDraft} />}
        <TripVisitProgress key={"visits:" + active.id} record={active} onToggle={index => {
          // Save snapshot metadata and route together: delete removes progress, and a quota error leaves both untouched.
          persist(records.map(r => r.id === active.id ? toggleSnapshotVisit(r, index) : r), "游览进度已更新。");
        }} />
        <h4>对比已保存行程</h4>
        {records.length < 2 ? <p>再保存一份行程，即可比较两份快照。</p> : <>
          <label htmlFor={comparisonSelectId}>选择对照快照</label>{" "}
          <select id={comparisonSelectId} style={{ maxWidth: "100%" }} value={comparison?.id ?? ""} onChange={event => setComparisonId(event.target.value)}>
            <option value="">请选择另一份快照</option>
            {records.filter(record => record.id !== active.id).map(record =>
              <option key={record.id} value={record.id}>{snapshotLabel(record)} · {new Date(record.savedAt).toLocaleString()}</option>)}
          </select>
          {comparison ? <>
            <p>基准：{snapshotLabel(active)}；对照：{snapshotLabel(comparison)}。</p>
            <ReplanChangeReview base={active.itinerary} replanned={comparison.itinerary} archive />
          </> : <p>选择后，查看对照行程中新增、移除或改期的地点。</p>}
        </>}
        <ItineraryTimeline key={"timeline:" + active.id} title={"只读：" + versionName(active.version)} itinerary={active.itinerary} />
      </>}
    </>}
  </section>;
}
