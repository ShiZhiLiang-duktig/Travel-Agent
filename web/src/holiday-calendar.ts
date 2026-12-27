/** 中国大陆 2027 年公开放假安排，离线静态快照，不推断个人休假。 */
export const HOLIDAY_SOURCE = "https://chinajob.mohrss.gov.cn/h5/c/2026-11-09/635850.shtml";
export const HOLIDAY_YEAR = 2027;
export const HOLIDAY_MAX_TRIP_DAYS = 7;

export type Holiday = {
  id: string;
  name: string;
  start: string;
  end: string;
  workdays: readonly string[];
};

export const HOLIDAYS: readonly Holiday[] = [
  { id: "new-year", name: "元旦", start: "2027-01-01", end: "2027-01-03", workdays: [] },
  { id: "spring", name: "春节", start: "2027-02-05", end: "2027-02-13", workdays: ["2027-01-31", "2027-02-14"] },
  { id: "qingming", name: "清明节", start: "2027-04-03", end: "2027-04-05", workdays: [] },
  { id: "labour", name: "劳动节", start: "2027-05-01", end: "2027-05-05", workdays: ["2027-05-08"] },
  { id: "dragon-boat", name: "端午节", start: "2027-06-09", end: "2027-06-09", workdays: [] },
  { id: "mid-autumn", name: "中秋节", start: "2027-09-15", end: "2027-09-15", workdays: [] },
  { id: "national", name: "国庆节", start: "2027-10-01", end: "2027-10-07", workdays: ["2027-09-26", "2027-10-09"] },
];

function dateMs(date: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const ms = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === date ? ms : null;
}

export function holidayDays(start: string, end: string): number {
  const a = dateMs(start), b = dateMs(end);
  return a === null || b === null || b < a ? 0 : (b - a) / 86400000 + 1;
}

/** 固定日历日期运算，不受 DST/浏览器时区改变天数影响。 */
export function holidayAvailableDates(holiday: Holiday, today: string): string[] {
  const start = dateMs(holiday.start);
  if (start === null || dateMs(today) === null) return [];
  const n = holidayDays(holiday.start, holiday.end);
  if (!n || n > 31) return [];
  return Array.from({ length: n }, (_, i) => new Date(start + i * 86400000).toISOString().slice(0, 10))
    .filter(date => date >= today);
}

export interface HolidaySelection { holidayId: string; start: string; end: string }

/** 预览不足七天时也不默认缩减已过日期或长假。 */
export function holidayDraft(holiday: Holiday, today: string): HolidaySelection {
  const dates = holidayAvailableDates(holiday, today);
  const whole = dates[0] === holiday.start && dates.length <= HOLIDAY_MAX_TRIP_DAYS;
  return { holidayId: holiday.id, start: whole ? holiday.start : "", end: whole ? holiday.end : "" };
}

export function holidayApplyError(selection: HolidaySelection, today: string, placedDays: readonly number[] = []): string {
  const holiday = HOLIDAYS.find(h => h.id === selection.holidayId);
  if (!holiday || !holidayAvailableDates(holiday, today).length) return "该假期已过或不在已收录的 2027 年安排内。";
  const { start, end } = selection;
  const days = holidayDays(start, end);
  if (!days || start < holiday.start || end > holiday.end || start < today) return "请选择假期内未过期的有效出发与结束日期。";
  if (days > HOLIDAY_MAX_TRIP_DAYS) return "单次行程最多 7 天，请明确选择 1–7 天的子区间。";
  if (placedDays.some(day => !Number.isInteger(day) || day < 1 || day > days)) {
    return "所选日期无法容纳现有手动路线的分天，请先调整地点的所属天数或选择更长区间。";
  }
  return "";
}
