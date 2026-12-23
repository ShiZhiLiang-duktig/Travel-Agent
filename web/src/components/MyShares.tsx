import { useState } from "react";
import { fetchMyShares } from "../api";

export default function MyShares() {
  const [data, setData] = useState<Awaited<ReturnType<typeof fetchMyShares>> | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [fallback, setFallback] = useState("");
  const [message, setMessage] = useState("");
  async function refresh() {
    setLoading(true); setError(""); setFallback(""); setMessage("");
    try { setData(await fetchMyShares()); }
    catch { setData(null); setError("无法加载分享，请重试。"); }
    finally { setLoading(false); }
  }
  return <details className="glass trip-checklist" onToggle={event => {
    if (event.currentTarget.open && !loading) void refresh();
  }}>
    <summary>我的分享</summary>
    <p>回看或重新复制最近 50 个分享链接。任何拿到链接的人仍可查看。</p>
    <button type="button" disabled={loading} onClick={() => void refresh()}>刷新分享列表</button>
    {loading && <p role="status">正在加载分享…</p>}
    {error && <p role="alert">{error}</p>}
    {data?.partial && <p>目前仅显示本地可用记录。</p>}
    {data && (data.shares.length ? <ul>{data.shares.map(item => {
      const url = `${location.origin}${location.pathname}#/s/${encodeURIComponent(item.slug)}`;
      return <li key={item.slug}>
        <a href={url} target="_blank" rel="noopener noreferrer">{item.title || item.city || "共享行程"}</a>{" "}
        <time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString()}</time>{" "}
        <button type="button" onClick={async () => {
          setMessage(""); setFallback("");
          try { await navigator.clipboard.writeText(url); setMessage("已复制分享链接。"); }
          catch { setFallback(url); setMessage("请手动复制下方链接。"); }
        }}>复制链接</button>
      </li>;
    })}</ul> : <p>还没有分享记录。</p>)}
    {message && <p role="status">{message}</p>}
    {fallback && <label>分享链接 <input readOnly value={fallback} onFocus={e => e.currentTarget.select()} /></label>}
  </details>;
}
