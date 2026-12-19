/** 本地出行清单只按账号、目的地和日期范围隔离，不上传或同步。 */
export const MAX_CHECKLIST_ITEMS = 50;
export const MAX_CHECKLIST_TEXT = 80;

export type ChecklistItem = { id: number; text: string; done: boolean };
type ChecklistStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type GetStorage = () => ChecklistStorage;

function validDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function tripChecklistScope(
  userId: number,
  destinations: readonly string[],
  start: string,
  end: string,
) {
  const cities = [...new Set(destinations.map((city) => city.trim()).filter(Boolean))].sort();
  if (!Number.isSafeInteger(userId) || userId < 1 || !cities.length ||
      !validDate(start) || !validDate(end) || start > end) return null;
  return { key: `tw_trip_checklist_v1:${JSON.stringify([userId, cities, start, end])}`, userId, cities, start, end };
}

export type ChecklistScope = NonNullable<ReturnType<typeof tripChecklistScope>>;

export function readChecklist(key: string, storage: GetStorage = () => localStorage) {
  let stored: string | null;
  try {
    stored = storage().getItem(key);
  } catch {
    return { items: [] as ChecklistItem[], available: false };
  }
  try {
    const parsed: unknown = stored ? JSON.parse(stored) : [];
    const items: ChecklistItem[] = [];
    const ids = new Set<number>();
    if (Array.isArray(parsed)) {
      for (const item of parsed) {
        if (items.length === MAX_CHECKLIST_ITEMS) break;
        if (!item || !Number.isSafeInteger(item.id) || item.id < 1 || ids.has(item.id) ||
            typeof item.text !== "string" || typeof item.done !== "boolean") continue;
        const text = item.text.trim().slice(0, MAX_CHECKLIST_TEXT);
        if (!text) continue;
        ids.add(item.id);
        items.push({ id: item.id, text, done: item.done });
      }
    }
    return { items, available: true };
  } catch {
    return { items: [] as ChecklistItem[], available: true };
  }
}

export function writeChecklist(key: string, items: ChecklistItem[], storage: GetStorage = () => localStorage) {
  try {
    const store = storage();
    if (items.length) store.setItem(key, JSON.stringify(items));
    else store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function updateChecklist(
  items: ChecklistItem[],
  action: { type: "add"; text: string } | { type: "toggle" | "remove"; id: number },
) {
  if (action.type === "add") {
    const text = action.text.trim().slice(0, MAX_CHECKLIST_TEXT);
    if (!text || items.length >= MAX_CHECKLIST_ITEMS) return items;
    const ids = new Set(items.map((item) => item.id));
    let id = 1;
    while (ids.has(id)) id++;
    return [...items, { id, text, done: false }];
  }
  if (action.type === "toggle") {
    return items.map((item) => item.id === action.id ? { ...item, done: !item.done } : item);
  }
  return items.filter((item) => item.id !== action.id);
}

/** 每个账号只保存一份模板；不保存日期、城市或完成状态。 */
const templateKey = (userId: number) => "tw_checklist_template_v1:" + userId;

function templateTexts(strings: readonly string[]): string[] {
  return [...new Set(strings.map(text => text.trim().slice(0, MAX_CHECKLIST_TEXT)).filter(Boolean))]
    .slice(0, MAX_CHECKLIST_ITEMS);
}

export function readChecklistTemplate(userId: number, storage: GetStorage = () => localStorage): string[] | null {
  try {
    const raw = storage().getItem(templateKey(userId));
    if (raw === null) return [];
    const value: unknown = JSON.parse(raw);
    if (!Array.isArray(value) || value.length > MAX_CHECKLIST_ITEMS ||
        !value.every(text => typeof text === "string" && text.trim() && text.length <= MAX_CHECKLIST_TEXT)) return null;
    return templateTexts(value);
  } catch { return null; }
}

export function writeChecklistTemplate(userId: number, items: readonly ChecklistItem[], storage: GetStorage = () => localStorage) {
  const texts = templateTexts(items.map(item => item.text));
  if (!texts.length) return false;
  try { storage().setItem(templateKey(userId), JSON.stringify(texts)); return true; }
  catch { return false; }
}

export function planChecklistTemplate(items: ChecklistItem[], template: string[]) {
  const existing = new Set(items.map(item => item.text));
  const missing = templateTexts(template).filter(text => !existing.has(text));
  const additions = missing.slice(0, Math.max(0, MAX_CHECKLIST_ITEMS - items.length));
  return {
    additions,
    overflow: missing.length - additions.length,
    next: additions.reduce((list, text) => updateChecklist(list, {type: "add", text}), items),
  };
}
