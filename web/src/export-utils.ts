/**
 * 行程导出工具（零依赖）：iCalendar 2.0 与离线纯文本。
 */
import type { IntercityLeg, IntercityLegs, ItineraryView } from "./api";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** 日期字符串（YYYY-MM-DD）加 n 天，返回同一个格式 */
function addDaysStr(dateStr: string, n: number): string {
  // 只计算日历日期，用 UTC 避免本地夏令时或跳过日期影响天数。
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 拒绝无日期、非标准格式以及 JS 自动进位的日期（如 2 月 30 日）。 */
function isTripDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date.startsWith("0000-")) return false;
  const value = new Date(`${date}T00:00:00Z`);
  return Number.isFinite(value.getTime()) && value.toISOString().slice(0, 10) === date;
}

/** "HH:MM" → 当天第几分钟，解析失败返回 fallback */
function toMinutes(hhmm: string, fallback: number): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || "").trim());
  if (!m) return fallback;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** 当天分钟数 → "YYYYMMDDTHHMMSS"（本地浮动时间，不写 Z，避免时区偏移） */
function icsDateTime(dateStr: string, minutes: number): string {
  const h = Math.floor(minutes / 60) % 24;
  const mi = minutes % 60;
  return `${dateStr.replace(/-/g, "")}T${pad2(h)}${pad2(mi)}00`;
}

/** iCalendar TEXT 转义：反斜杠、分号、逗号、换行 */
function icsEscape(s: string): string {
  return (s || "")
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r?\n/g, "\\n");
}

/** 只保留正选行程项（排除备用项），并按天 + 开始时间排序 */
function activeItems(itinerary: ItineraryView) {
  return itinerary.items
    .filter((i) => !i.is_backup)
    .slice()
    .sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
}

/** 只有约束通过且明确无需审批的重规划，才可当作行程导出。 */
export function replanTextExportBlock(
  itinerary: ItineraryView,
  status: { post_pass?: boolean; need_approval?: boolean },
): string {
  if (status.post_pass !== true) return "重规划未通过约束校验，暂不能下载";
  if (status.need_approval === true) return "重规划待审批，暂不能下载";
  if (status.need_approval !== false) return "审批状态未确认，暂不能下载";
  return itinerary.items.some((item) => !item.is_backup) ? "" : "没有可下载的正式行程";
}

function formatTransportText(direction: "去程" | "返程", leg: IntercityLeg): string {
  if (leg.cost === null || leg.hours === null) return `${direction}：${leg.from} → ${leg.to} · 暂无估算`;
  return `${direction}（估算）：${leg.label} · ${leg.from} → ${leg.to} · 约 ${leg.hours} 小时 · ¥${leg.cost}/人`;
}

/** 生成离线行程单；未选日期时只标天数，不猜具体日期。 */
export function formatItineraryText(
  itinerary: ItineraryView,
  startDate: string,
  tripName = "途稳行程",
  intercity?: IntercityLegs,
): string | null {
  const items = activeItems(itinerary);
  if (!items.length) return null;

  const byDay = new Map<number, typeof items>();
  for (const item of items) {
    if (!byDay.has(item.day)) byDay.set(item.day, []);
    byDay.get(item.day)!.push(item);
  }
  if (intercity) {
    for (const leg of [intercity.outbound, intercity.inbound]) {
      if (leg && !byDay.has(leg.day)) byDay.set(leg.day, []);
    }
  }

  const lines = [tripName];
  const hasDate = isTripDate(startDate);
  for (const [day, stops] of [...byDay].sort(([a], [b]) => a - b)) {
    const date = hasDate ? ` · ${addDaysStr(startDate, day - 1)}` : "";
    lines.push("", `第 ${day} 天${date}`);
    if (intercity?.outbound.day === day) lines.push(formatTransportText("去程", intercity.outbound));
    for (const item of stops) {
      lines.push(
        `${item.start}–${item.end}  ${item.poi}`,
        `  步行 ${item.walking_min} 分钟 · 台阶 ${item.stairs} 级 · 费用 ¥${item.cost}`,
      );
    }
    if (intercity?.inbound?.day === day) lines.push(formatTransportText("返程", intercity.inbound));
  }
  return lines.join("\r\n") + "\r\n";
}

export function exportItineraryText(
  itinerary: ItineraryView,
  startDate: string,
  tripName = "途稳行程",
  intercity?: IntercityLegs,
): boolean {
  const text = formatItineraryText(itinerary, startDate, tripName, intercity);
  if (text === null) return false;
  // 写入 UTF-8 BOM，让不按 UTF-8 打开纯文本的编辑器也能识别中文。
  downloadFile(new Blob(["\uFEFF", text], { type: "text/plain;charset=utf-8" }), tripName, "txt");
  return true;
}

/**
 * 导出 ICS 日历文件。
 * @param startDate 出行首日 YYYY-MM-DD；未设置有效日期时不生成文件
 * @param tripName 日历事件标题前缀，如「途稳 · 苏州 3 日」
 */
export function exportItineraryIcs(
  itinerary: ItineraryView,
  startDate: string,
  tripName = "途稳行程",
): "exported" | "needs-date" | "no-stops" {
  const items = activeItems(itinerary);
  if (!items.length) return "no-stops";
  if (!isTripDate(startDate)) return "needs-date";

  const now = new Date();
  const stamp = `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(
    now.getUTCDate(),
  )}T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;

  const lines: string[] = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//TuWen Travel//Itinerary//CN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsEscape(tripName)}`,
  ];

  items.forEach((it, idx) => {
    const date = addDaysStr(startDate, Math.max(0, it.day - 1));
    const startMin = toMinutes(it.start, 9 * 60);
    const endMin = Math.max(startMin + 30, toMinutes(it.end, startMin + 90));
    const desc = [
      `城市：${it.city || "-"}`,
      `步行 ${it.walking_min ?? 0} 分钟 · 台阶 ${it.stairs ?? 0}`,
      `花费 ¥${it.cost ?? 0}`,
      `来源：${it.source || "-"}`,
    ].join("\n");
    lines.push(
      "BEGIN:VEVENT",
      `UID:tuwen-${date.replace(/-/g, "")}-${idx}@travel-agent-pi`,
      `DTSTAMP:${stamp}`,
      `DTSTART:${icsDateTime(date, startMin)}`,
      `DTEND:${icsDateTime(date, endMin)}`,
      `SUMMARY:${icsEscape(`${tripName}｜D${it.day} ${it.poi}`)}`,
      `LOCATION:${icsEscape(it.city || "")}`,
      `DESCRIPTION:${icsEscape(desc)}`,
      "END:VEVENT",
    );
  });
  lines.push("END:VCALENDAR");

  const blob = new Blob([lines.join("\r\n")], {
    type: "text/calendar;charset=utf-8",
  });
  downloadFile(blob, tripName, "ics");
  return "exported";
}

function downloadFile(blob: Blob, tripName: string, extension: "ics" | "txt"): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${tripName.replace(/[\\/:*?"<>|]/g, "_")}.${extension}`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
