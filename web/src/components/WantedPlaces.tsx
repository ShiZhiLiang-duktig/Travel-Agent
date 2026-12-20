import { useId, useRef, useState } from "react";
import { searchPois, type DataSource, type PoiSnapshot } from "../api";
import { readWantedPlaces, wantedPlace, WANTED_LIMIT, writeWantedPlaces } from "../wanted-places";

export default function WantedPlaces({ userId, city, source, selectedIds, onAdd }: {
  userId: number; city: string; source: DataSource; selectedIds: ReadonlySet<string>; onAdd: (p: PoiSnapshot) => void;
}) {
  const [saved, setSaved] = useState(() => readWantedPlaces(userId));
  const [name, setName] = useState("");
  const [scope, setScope] = useState("");
  const [results, setResults] = useState<PoiSnapshot[]>([]);
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const id = useId();
  const request = useRef(0);
  const resetSearch = () => {
    request.current++;
    setResults([]);
    setLoading(false);
    setNotice("");
    setError("");
  };
  const store = (next: PoiSnapshot[], message: string) => {
    setNotice("");
    if (!writeWantedPlaces(userId, next)) {
      setError("无法保存到浏览器，原有收藏未改动。可重试。");
      return;
    }
    setSaved(next);
    setError("");
    setNotice(message);
  };

  return <section className="glass trip-checklist" aria-label="想去地点">
    <h3>想去地点</h3>
    <p>收藏地点，下次直接加入手动路线第 1 天。按账号保存在当前浏览器，不会同步或分享。</p>
    {saved === null ? <>
      <p role="alert">无法读取收藏，暂不覆盖原记录。</p>
      <button type="button" className="btn-ghost" onClick={() => setSaved(readWantedPlaces(userId))}>重新读取</button>
    </> : <>
      <form className="trip-checklist-add" onSubmit={async event => {
        event.preventDefault();
        if (!name.trim() || loading) return;
        const token = ++request.current;
        setLoading(true); setError(""); setNotice(""); setResults([]);
        try {
          const matches = (await searchPois(name.trim(), scope.trim() || city, source))
            .map(wantedPlace).filter((p): p is PoiSnapshot => p !== null);
          if (token !== request.current) return;
          const unique = [...new Map(matches.map(p => [p.id,p])).values()].slice(0,8);
          setResults(unique);
          if (!unique.length) setNotice("没有可收藏的地点，试试其他名称或城市。");
        } catch {
          if (token === request.current) setError("搜索失败，请重试。");
        } finally { if (token === request.current) setLoading(false); }
      }}>
        <label htmlFor={id+"city"}>搜索城市</label>
        <input id={id+"city"} value={scope} maxLength={40} placeholder={city} onChange={e => {setScope(e.target.value); resetSearch();}} />
        <label htmlFor={id+"name"}>地点名称</label>
        <input id={id+"name"} value={name} maxLength={80} onChange={e => {setName(e.target.value); resetSearch();}} />
        <button type="submit" className="btn-ghost" disabled={!name.trim() || loading}>
          {loading ? "搜索中…" : "搜索想去地点"}
        </button>
      </form>
      {results.length > 0 && <ul className="trip-checklist-items">{results.map(p => {
        const alreadySaved = saved.some(s => s.id === p.id);
        return <li key={p.id}><span>{p.name} · {p.city}</span>
          <button type="button" className="btn-ghost" disabled={saved.length >= WANTED_LIMIT || alreadySaved}
            onClick={() => {if (!alreadySaved && saved.length < WANTED_LIMIT) store([...saved,p],"已收藏。");}}>
            {alreadySaved ? "已收藏" : "收藏地点"}
          </button>
        </li>;
      })}</ul>}
      <h4>已收藏地点</h4>
      {saved.length >= WANTED_LIMIT && <p>收藏已满，可移除旧收藏后再添加。</p>}
      {saved.length ? <ul className="trip-checklist-items">{saved.map(p => (
        <li key={p.id}><span>{p.name} · {p.city}</span>
          <button type="button" className="btn-ghost" disabled={selectedIds.has(p.id)} onClick={() => {
            if (selectedIds.has(p.id)) return;
            onAdd(p); setError(""); setNotice("已加入手动路线第 1 天。");
          }}>{selectedIds.has(p.id) ? "已在路线中" : "加入手动路线"}</button>
          <button type="button" className="btn-ghost" onClick={() => store(saved.filter(x => x.id !== p.id),"已移除收藏，路线未改动。")}>
            移除收藏
          </button>
        </li>
      ))}</ul> : <p>还没有收藏地点。</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </>}
  </section>;
}
