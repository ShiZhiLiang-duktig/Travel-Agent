/** 扰动重规划结果：摘要 + 重规划后行程 + 可折叠基线对比 */
import { useState } from "react";
import type { ItineraryView } from "../api";
import { exportItineraryText, replanTextExportBlock } from "../export-utils";
import ItineraryTimeline from "./ItineraryTimeline";
import ReplanChangeReview from "./ReplanChangeReview";

export default function ReplanPanel({
  detail,
  base,
  replanned,
  startDate,
  city,
}: {
  detail: any;
  base: ItineraryView | null;
  replanned: ItineraryView;
  startDate: string;
  city: string;
}) {
  const [showBase, setShowBase] = useState(false);
  const blocked = replanTextExportBlock(replanned, detail);
  const validation = detail.post_pass === true ? "通过" : detail.post_pass === false ? "未通过" : "未确认";
  const approval = detail.need_approval === true ? "待审批" : detail.need_approval === false ? "无需审批" : "未确认";
  const title = city && city !== "未选择城市" ? `${city} · 途稳重规划行程` : "途稳重规划行程";
  return (
    <div className="fade-up" style={{ marginTop: 8 }}>
      <div className="section-title">
        <span className="accent-bar" />
        <h3>扰动重规划结果</h3>
        <span className="meta">
          <span className="pill violet">扰动：{detail.disruption}</span>
          <span className={detail.post_pass === true ? "pill green" : detail.post_pass === false ? "pill red" : "pill"}>
            重规划后约束{validation}
          </span>
        </span>
      </div>

      <div className="glass" style={{ padding: "16px 20px", marginBottom: 16, display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 12 }}>
        <SummaryItem label="改动节点数" value={`${detail.changed_count}`} />
        <SummaryItem label="改动景点" value={detail.changed_items?.join("、") || "—"} />
        <SummaryItem label="新增花费" value={`¥${detail.added_cost}`} />
        <SummaryItem label="审批状态" value={approval} />
      </div>

      <ReplanChangeReview base={base} replanned={replanned} />

      <ItineraryTimeline title="重规划后行程" itinerary={replanned} />

      <div className="export-bar">
        <button
          type="button"
          className="btn-ghost export-btn"
          disabled={Boolean(blocked)}
          onClick={() => {
            if (!blocked) exportItineraryText(replanned, startDate, title);
          }}
        >
          下载重规划行程单
        </button>
        {blocked && <span className="export-hint">{blocked}</span>}
      </div>

      {base && (
        <div style={{ marginTop: 12 }}>
          <button
            className="btn-ghost"
            style={{ padding: "6px 14px", borderRadius: 10, cursor: "pointer" }}
            onClick={() => setShowBase((v) => !v)}
          >
            {showBase ? "收起基线行程" : "对比基线行程"}
          </button>
          {showBase && (
            <div style={{ marginTop: 12, opacity: 0.85 }}>
              <ItineraryTimeline title="基线行程（扰动前）" itinerary={base} />
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div style={{ fontSize: 11.5, color: "var(--text-3)", fontWeight: 600 }}>{label}</div>
      <div style={{ fontSize: 15, fontWeight: 700, marginTop: 4, color: "var(--text)" }}>{value}</div>
    </div>
  );
}
