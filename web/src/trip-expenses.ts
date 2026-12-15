import type { ChecklistScope } from "./trip-checklist";

export const MAX_EXPENSES = 100;
const MAX_CENTS = 99_999_999;
export type Expense = { title: string; cents: number };
type StorageAccess = () => Pick<Storage, "getItem" | "setItem">;

export function expenseKey(scope: ChecklistScope): string {
  return scope.key.replace(/^tw_trip_checklist_v1:/, "tw_trip_expenses_v1:");
}

export function expenseCents(value: string): number | null {
  const parts = /^(\d{1,6})(?:\.(\d{1,2}))?$/.exec(value.trim());
  if (!parts) return null;
  const cents = Number(parts[1]) * 100 + Number((parts[2] ?? "").padEnd(2, "0"));
  return cents > 0 && cents <= MAX_CENTS ? cents : null;
}

export const expenseYuan = (cents: number) => (cents / 100).toFixed(2);

function isExpense(value: unknown): value is Expense {
  if (!value || typeof value !== "object") return false;
  const { title, cents } = value as Partial<Expense>;
  return typeof title === "string" && !!title.trim() && title.length <= 80 &&
    typeof cents === "number" && Number.isSafeInteger(cents) && cents > 0 && cents <= MAX_CENTS;
}

// Return null on malformed or inaccessible data so the editor never replaces it with a new empty list.
export function readExpenses(key: string, storage: StorageAccess = () => localStorage): Expense[] | null {
  try {
    const raw: unknown = JSON.parse(storage().getItem(key) ?? "[]");
    return Array.isArray(raw) && raw.length <= MAX_EXPENSES && raw.every(isExpense) ? raw : null;
  } catch { return null; }
}

export function writeExpenses(key: string, entries: Expense[], storage: StorageAccess = () => localStorage): boolean {
  try {
    storage().setItem(key, JSON.stringify(entries));
    return true;
  } catch { return false; }
}
