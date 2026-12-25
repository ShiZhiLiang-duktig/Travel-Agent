export const MAX_PARTICIPANTS = 12;
export type SharedExpense = { cents: number; payer: number };

export function calculateSettlement(count: number, expenses: SharedExpense[]) {
  if (!Number.isInteger(count) || count < 2 || count > MAX_PARTICIPANTS ||
      expenses.length === 0 || expenses.length > 100 ||
      expenses.some(e => !Number.isSafeInteger(e.cents) || e.cents <= 0 ||
        e.cents > 99_999_999 || !Number.isInteger(e.payer) || e.payer < 0 || e.payer >= count)) return null;
  const paid = Array<number>(count).fill(0);
  let total = 0;
  for (const expense of expenses) {
    paid[expense.payer] += expense.cents;
    total += expense.cents;
  }
  // Split the aggregate, not each receipt, so the first participants get at most one extra cent.
  const quotient = Math.floor(total / count);
  const remainder = total % count;
  const members = paid.map((amount, index) => {
    const share = quotient + (index < remainder ? 1 : 0);
    return { paid: amount, share, balance: amount - share };
  });
  const remaining = members.map(m => m.balance);
  const transfers: { from: number; to: number; cents: number }[] = [];
  for (let from = 0; from < count; from++) {
    for (let to = 0; remaining[from] < 0 && to < count; to++) {
      if (remaining[to] <= 0) continue;
      const cents = Math.min(-remaining[from], remaining[to]);
      transfers.push({ from, to, cents });
      remaining[from] += cents;
      remaining[to] -= cents;
    }
  }
  return { total, members, transfers };
}
