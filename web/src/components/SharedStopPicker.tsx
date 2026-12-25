import { useEffect, useId, useRef, useState } from "react";
import { fetchCities, searchPois, type DataSource, type ManualStop, type PoiSnapshot } from "../api";
import { readSnapshots, type RouteSnapshot } from "../route-snapshots";
import { previewSharedStops, sharedStopCandidates } from "../shared-stop-import";

export type SharedStopDraft = {
  source: DataSource; cities: string[]; days: number; stops: ManualStop[]; blocked: boolean; onAppend: (stops: ManualStop[]) => boolean;
};

function ResolveStop({ name, cities, onChoice }: { name: string; cities: string[]; onChoice: (choice: PoiSnapshot | null) => void }) {
  const selectId = useId();
  const active = useRef(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "error">("idle");
  const [candidates, setCandidates] = useState<PoiSnapshot[]>([]);
  const [chosen, setChosen] = useState("");
  useEffect(() => { active.current = true; return () => { active.current = false; }; }, []);
  const search = async () => {
    setChosen(""); setCandidates([]); onChoice(null); setState("loading");
    try {
      const groups = await Promise.all(cities.map(async city => sharedStopCandidates(name, city, await searchPois(name, city, "local"))));
      if (!active.current) return;
      // IDs are canonical and the manual route only permits one instance of each ID.
      const unique = Array.from(new Map(groups.flat().map(poi => [poi.id, poi])).values());
      setCandidates(unique); setState("ready");
    } catch { if (active.current) setState("error"); }
  };
  return <div className="shared-stop-resolution">
    <button type="button" className="btn-ghost" disabled={state === "loading"} onClick={() => void search()}>
      {state === "error" ? "重试匹配" : state === "ready" ? "重新匹配" : "查找地点"}
    </button>
    {state === "loading" && <p role="status">正在当前城市的内置地点库查找…</p>}
    {state === "error" && <p role="alert">地点库请求失败，未改动草稿。请重试。</p>}
    {state === "ready" && !candidates.length && <p>内置地点库无同名地点。取消勾选后继续，或稍后在地图中手动搜索。</p>}
    {state === "ready" && !!candidates.length && <>
      <label htmlFor={selectId}>{name}：{candidates.length > 1 ? "有多个同名地点，请确认城市及地点" : "请确认匹配"}</label>{" "}
      <select id={selectId} value={chosen} onChange={event => {
        const id = event.target.value;
        setChosen(id); onChoice(candidates.find(poi => poi.id === id) ?? null);
      }}>
        <option value="">请选择实际地点</option>
        {candidates.map(poi => <option key={poi.id} value={poi.id}>{poi.city} · {poi.name} · {typeof poi.address === "string" && poi.address ? poi.address : poi.category}（{poi.id}）</option>)}
      </select>
    </>}
  </div>;
}

function PickSession({ userId, record, draft, close }: { userId: number; record: RouteSnapshot; draft: SharedStopDraft; close: () => void }) {
  const dayId = useId();
  const cityId = useId();
  const [catalogCities, setCatalogCities] = useState<string[]>([]);
  const [cities, setCities] = useState<string[]>([]);
  const [cityState, setCityState] = useState<"loading" | "ready" | "error">("loading");
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    setCityState("loading");
    fetchCities("local").then(result => {
      if (!Array.isArray(result) || !result.length || !result.every(value => typeof value === "string" && !!value.trim())) throw new Error("Invalid city catalog");
      if (!active) return;
      const available = [...new Set(result)];
      // Suggest only cities present in the actual catalog; the user can adjust before searching.
      const suggested = [...new Set([...draft.cities, ...record.itinerary.items.map(item => item.city)])].filter(city => available.includes(city));
      setCatalogCities(available); setCities(suggested.slice(0, 5)); setCityState("ready");
    }).catch(() => { if (active) setCityState("error"); });
    return () => { active = false; };
  // The containing picker remounts when draft city/date or archive changes.
  }, [retry]);
  const [day, setDay] = useState(1);
  const [selected, setSelected] = useState<number[]>([]);
  const [resolved, setResolved] = useState<Record<number, PoiSnapshot | null>>({});
  const [error, setError] = useState("");
  const chosen = selected.slice().sort((a, b) => a - b).map(index => resolved[index]).filter((poi): poi is PoiSnapshot => !!poi);
  const preview = previewSharedStops(draft.stops, chosen, day, draft.days, cities);
  const allResolved = selected.length > 0 && chosen.length === selected.length;
  const apply = () => {
    if (draft.blocked || !allResolved || !preview.additions.length || preview.invalid) return;
    // The selected local archive may have been changed/deleted in a second tab meanwhile.
    const fresh = readSnapshots(userId)?.find(item => item.id === record.id && item.version === "shared" && item.shareSlug === record.shareSlug);
    if (!fresh || JSON.stringify(fresh.itinerary) !== JSON.stringify(record.itinerary)) {
      setError("共享存档已变化或无法读取，未改动草稿。请取消后重新打开存档。"); return;
    }
    if (!draft.onAppend(preview.additions)) {
      setError("无法保存当前草稿，未追加任何地点。请检查浏览器存储空间后重试。"); return;
    }
    close();
  };
  return <div className="shared-stop-picker" aria-label="从共享行程选地点">
    <p>只查询所选城市的内置地点库，需逐个确认。共享原时间、费用和其他信息不会进入草稿；地点库也不是实时核验。</p>
    {cityState === "loading" && <p role="status">正在读取内置地点库城市…</p>}
    {cityState === "error" && <p role="alert">无法读取内置地点库城市，未改动草稿。 <button type="button" className="btn-ghost" onClick={() => setRetry(value => value+1)}>重试读取城市</button></p>}
    {cityState === "ready" && <>
      <p>匹配城市仅影响此次查找，最多选择 5 个，不改变当前草稿。</p>
      <label htmlFor={cityId}>匹配城市（可多选）</label>{" "}
      <select id={cityId} multiple value={cities} onChange={event => {
        const next = Array.from(event.target.selectedOptions, option => option.value);
        if (next.length > 5) { setError("最多选择 5 个匹配城市。"); return; }
        setCities(next); setResolved({}); setError("");
      }}>
        {catalogCities.map(city => <option key={city} value={city}>{city}</option>)}
      </select>
      {!cities.length && <p>请选择要查找的城市。</p>}
    </>}
    <label htmlFor={dayId}>加入哪一天</label>{" "}
    <select id={dayId} value={day} onChange={event => setDay(Number(event.target.value))}>
      {Array.from({ length: draft.days }, (_, i) => <option key={i+1} value={i+1}>第 {i+1} 天</option>)}
    </select>
    <ul className="shared-stop-options">
      {record.itinerary.items.map((item, index) => <li key={index}>
        <label><input type="checkbox" checked={selected.includes(index)} onChange={event => {
          const checked = event.target.checked;
          setSelected(previous => checked ? [...previous, index] : previous.filter(value => value !== index));
          setResolved(previous => { const next = {...previous}; delete next[index]; return next; });
        }} /> 第 {item.day} 天 · {item.poi}（分享地点：{item.city || "未标注城市"}）</label>
        {selected.includes(index) && cityState === "ready" && cities.length > 0 && <ResolveStop key={JSON.stringify(cities)} name={item.poi} cities={cities} onChoice={choice => setResolved(previous => ({...previous, [index]: choice}))} />}
      </li>)}
    </ul>
    <h4>追加预览 · 第 {day} 天</h4>
    <p role="status">已选 {selected.length} 站 · 已确认 {chosen.length} 站 · 重复 {preview.duplicates} 站 · 将新增 {preview.additions.length} 站</p>
    {preview.additions.length > 0 && <ol>{preview.additions.map(stop => <li key={stop.id}>{stop.city} · {stop.name}</li>)}</ol>}
    {!allResolved && selected.length > 0 && <p>请确认每个选中地点，或取消勾选无法匹配的地点。</p>}
    {preview.duplicates > 0 && <p>草稿内已有或重复确认的地点不会再加入。</p>}
    {draft.blocked && <p>请先结束当前路线优化或处理改动提案。</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" className="btn-ghost" onClick={close}>取消选取</button>{" "}
    <button type="button" className="btn-ghost" disabled={draft.blocked || !allResolved || !preview.additions.length || !!preview.invalid} onClick={apply}>追加到手动路线</button>
  </div>;
}

export default function SharedStopPicker({ userId, record, draft }: { userId: number; record: RouteSnapshot; draft: SharedStopDraft }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  if (draft.source !== "local") return <p>从共享行程复用地点仅支持内置数据模式，避免把内置地点混入在线草稿。请先处理当前在线草稿，再另行使用内置模式（切换数据源会清空草稿）。</p>;
  if (!Number.isInteger(draft.days) || draft.days < 1 || draft.days > 60) return <p>当前行程天数无效，请调整日期后再选取地点。</p>;
  return <div className="shared-stop-picker">
    {!open ? <button type="button" className="btn-ghost" disabled={draft.blocked} onClick={() => { setOpen(true); setMessage(""); }}>从共享行程选地点</button> :
      <PickSession userId={userId} record={record} draft={{...draft, onAppend: additions => {
        if (!draft.onAppend(additions)) return false;
        setMessage(`已追加 ${additions.length} 站到第 ${additions[0].day} 天。`);
        return true;
      }}} close={() => setOpen(false)} />}
    {message && <p role="status">{message}</p>}
  </div>;
}
