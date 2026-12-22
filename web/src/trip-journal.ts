import type { ChecklistScope } from "./trip-checklist";
export const JOURNAL_LIMIT = 60;
export const NOTE_LIMIT = 1000;
export const journalKey = (scope: ChecklistScope) => "tw_trip_journal_v1:" + scope.key;

type Notes = Record<string, string>;
type Access = () => Pick<Storage, "getItem" | "setItem">;

export function journalDayCount(scope: ChecklistScope): number {
  return Math.min(JOURNAL_LIMIT, 1 + Math.round((Date.parse(scope.end) - Date.parse(scope.start)) / 86400000));
}
export function readJournal(key: string, storage: Access = () => localStorage): Notes | null {
  try {
    const value: unknown = JSON.parse(storage().getItem(key) ?? "{}");
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    if (Object.entries(value).some(([day, text]) => !/^[1-9]\d?$/.test(day) ||
      Number(day) > JOURNAL_LIMIT || typeof text !== "string" || !text.trim() || text.length > NOTE_LIMIT)) return null;
    return value as Notes;
  } catch { return null; }
}

export function writeJournal(key: string, notes: Notes, storage: Access = () => localStorage): boolean {
  try { storage().setItem(key, JSON.stringify(notes)); return true; }
  catch { return false; }
}
