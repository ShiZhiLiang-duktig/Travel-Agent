import type { ItineraryItemView, ItineraryView } from "../api";
import { buildReplanReview, type ReplanChange } from "../replan-review";

const slot = (item: ItineraryItemView) => `第 ${item.day} 天 ${item.start}–${item.end}`;

function describeChange(change: ReplanChange): string {
  switch (change.kind) {
    case "added":
      return `新增：${change.after.poi} · ${slot(change.after)}`;
    case "removed":
      return `移除：${change.before.poi} · 原 ${slot(change.before)}`;
    case "rescheduled":
      return `改期：${change.after.poi} · 原 ${slot(change.before)} → 新 ${slot(change.after)}`;
  }
}

export default function ReplanChangeReview({
  base,
  replanned,
  archive = false,
}: {
  base: ItineraryView | null;
  replanned: ItineraryView;
  archive?: boolean;
}) {
  const days = base ? buildReplanReview(base, replanned) : [];
  return (
    <section className="glass replan-review" aria-label="逐日变更">
      <h4>逐日变更</h4>
      {!base ? (
        <p>当前没有扰动前的行程，无法对比。</p>
      ) : !days.length ? (
        <p>{archive ? "两份快照的正式行程地点和相对天数、时段相同。" : "与扰动前相比，正式行程的地点和时段均未变化。"}</p>
      ) : (
        <>
          <p>{archive ? "按行程第几天比较地点和时段，不按日历日期对齐；跨天改期归到对照行程的新时段。" : "这里只列变化的地点和时段；跨天改期归到调整后的那天。"}</p>
          {days.map(({ day, changes }) => (
            <div key={day} className="replan-review-day">
              <h5>第 {day} 天</h5>
              <ul>
                {changes.map((change, index) => <li key={index}>{describeChange(change)}</li>)}
              </ul>
            </div>
          ))}
        </>
      )}
    </section>
  );
}
