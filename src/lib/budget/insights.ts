import {
  categoryLabel,
  inJalaliMonth,
  shiftJalaliMonth,
  type Board,
  type RecurringExpenseDecision,
  type RecurringFrequency,
  type Tx,
} from "./model.ts";

export type CategoryComparison = {
  id: string;
  label: string;
  currentRials: number;
  previousRials: number;
  changeRials: number;
  changePercent: number | null;
};

export type MonthlyExpenseComparison = {
  currentRials: number;
  previousRials: number;
  changeRials: number;
  changePercent: number | null;
  previousAvailable: boolean;
  categories: CategoryComparison[];
};

export type RecurringCandidate = {
  signature: string;
  title: string;
  category: string;
  ownerMemberId: string | null;
  frequency: RecurringFrequency;
  estimatedRials: number;
  lastOccurrence: string;
  occurrenceCount: number;
  transactionIds: string[];
  decision?: RecurringExpenseDecision;
};

export type PrivateExpenseTotal = {
  memberId: string;
  title: string;
  rials: number;
  share: number;
};

export function distributeMonthlyExpenses(
  transactions: Tx[],
  members: Board["members"],
  jy: number,
  jm: number,
) {
  const expenses = transactions.filter(
    (tx) => tx.kind === "expense" && inJalaliMonth(tx.date, jy, jm),
  );
  const privateRows = new Map<string, number>();
  let sharedRials = 0;
  for (const tx of expenses) {
    const owner = tx.expenseOwnerMemberId === undefined ? tx.memberId : tx.expenseOwnerMemberId;
    if (!owner) {
      sharedRials += tx.rials;
    } else {
      privateRows.set(owner, (privateRows.get(owner) ?? 0) + tx.rials);
    }
  }
  const privateRials = [...privateRows.values()].reduce((total, amount) => total + amount, 0);
  const privateExpenses: PrivateExpenseTotal[] = [...privateRows.entries()]
    .map(([memberId, rials]) => ({
      memberId,
      title: members.find((member) => member.id === memberId)?.title ?? "عضو حذف‌شده",
      rials,
      share: privateRials ? rials / privateRials : 0,
    }))
    .sort((a, b) => b.rials - a.rials);
  return { privateRials, privateExpenses, sharedRials };
}

function median(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}

function normalizedDescription(note: string) {
  return note
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function recurringSignature(category: string, note: string, ownerMemberId: string | null) {
  return JSON.stringify([category, normalizedDescription(note), ownerMemberId]);
}

function percentChange(current: number, previous: number) {
  return previous > 0 ? ((current - previous) / previous) * 100 : null;
}

export function compareMonthlyExpenses(
  transactions: Tx[],
  categories: Board["categories"],
  jy: number,
  jm: number,
): MonthlyExpenseComparison {
  const previousMonth = shiftJalaliMonth(jy, jm, -1);
  const current = transactions.filter(
    (tx) => tx.kind === "expense" && inJalaliMonth(tx.date, jy, jm),
  );
  const previous = transactions.filter(
    (tx) => tx.kind === "expense" && inJalaliMonth(tx.date, previousMonth.jy, previousMonth.jm),
  );
  const sum = (rows: Tx[]) => rows.reduce((total, tx) => total + tx.rials, 0);
  const currentRials = sum(current);
  const previousRials = sum(previous);
  const currentByCategory = new Map<string, number>();
  const previousByCategory = new Map<string, number>();
  for (const tx of current) currentByCategory.set(tx.category, (currentByCategory.get(tx.category) ?? 0) + tx.rials);
  for (const tx of previous) previousByCategory.set(tx.category, (previousByCategory.get(tx.category) ?? 0) + tx.rials);
  const ids = new Set([...currentByCategory.keys(), ...previousByCategory.keys()]);
  const previousAvailable = previous.length > 0;
  const categoryRows = [...ids].map((id) => {
    const now = currentByCategory.get(id) ?? 0;
    const before = previousByCategory.get(id) ?? 0;
    return {
      id,
      label: categoryLabel(id, categories),
      currentRials: now,
      previousRials: before,
      changeRials: now - before,
      changePercent: previousAvailable ? percentChange(now, before) : null,
    };
  });
  categoryRows.sort((a, b) => b.currentRials - a.currentRials || a.label.localeCompare(b.label, "fa"));
  return {
    currentRials,
    previousRials,
    changeRials: currentRials - previousRials,
    changePercent: previousAvailable ? percentChange(currentRials, previousRials) : null,
    previousAvailable,
    categories: categoryRows,
  };
}

function ownerOf(tx: Tx) {
  return tx.expenseOwnerMemberId === undefined ? tx.memberId : tx.expenseOwnerMemberId;
}

export function detectRecurringExpenses(
  transactions: Tx[],
  decisions: RecurringExpenseDecision[] = [],
): RecurringCandidate[] {
  const groups = new Map<string, Tx[]>();
  for (const tx of transactions) {
    const description = normalizedDescription(tx.note);
    if (tx.kind !== "expense" || description.length < 2) continue;
    const signature = recurringSignature(tx.category, description, ownerOf(tx));
    const rows = groups.get(signature) ?? [];
    rows.push(tx);
    groups.set(signature, rows);
  }
  const decisionBySignature = new Map(decisions.map((decision) => [decision.signature, decision]));
  const results: RecurringCandidate[] = [];
  for (const [signature, rows] of groups) {
    const byDate = new Map<string, Tx[]>();
    for (const tx of rows) {
      const daily = byDate.get(tx.date) ?? [];
      daily.push(tx);
      byDate.set(tx.date, daily);
    }
    const occurrences = [...byDate.entries()]
      .map(([date, items]) => ({
        date,
        amount: items.reduce((total, item) => total + item.rials, 0),
        ids: items.map((item) => item.id),
        timestamp: Date.parse(`${date}T12:00:00Z`),
      }))
      .sort((a, b) => a.timestamp - b.timestamp);
    if (occurrences.length < 3) continue;
    const intervals = occurrences.slice(1).map((occurrence, index) =>
      (occurrence.timestamp - occurrences[index].timestamp) / 86_400_000,
    );
    const intervalMedian = median(intervals);
    const frequency: RecurringFrequency | null =
        intervalMedian >= 6 && intervalMedian <= 8 && intervals.every((interval) => interval >= 6 && interval <= 8)
        ? "weekly"
          : intervalMedian >= 26 && intervalMedian <= 35 && intervals.every((interval) => interval >= 26 && interval <= 35)
          ? "monthly"
          : null;
    if (!frequency) continue;
    const amounts = occurrences.map((occurrence) => occurrence.amount);
    const estimatedRials = Math.round(median(amounts));
    if (estimatedRials <= 0 || Math.max(...amounts) - Math.min(...amounts) > estimatedRials * 0.3) continue;
    const tx = rows[0];
    results.push({
      signature,
      title: tx.note.trim().slice(0, 80),
      category: tx.category,
      ownerMemberId: ownerOf(tx),
      frequency,
      estimatedRials,
      lastOccurrence: occurrences[occurrences.length - 1].date,
      occurrenceCount: occurrences.length,
      transactionIds: occurrences.flatMap((occurrence) => occurrence.ids),
      decision: decisionBySignature.get(signature),
    });
  }
  return results.sort((a, b) => b.estimatedRials - a.estimatedRials);
}

export function buildMonthlyFinancialReport(
  comparison: MonthlyExpenseComparison,
  recurring: RecurringCandidate[],
  privateByMember: { title: string; rials: number; share: number }[],
  sharedRials: number,
) {
  const sentences: string[] = [];
  if (!comparison.currentRials) {
    sentences.push("در این ماه هزینه‌ای ثبت نشده است.");
  } else {
    sentences.push(`جمع هزینه‌های ماه ${comparison.currentRials.toLocaleString("fa-IR")} تومان است.`);
  }
  if (comparison.previousAvailable) {
    const direction = comparison.changeRials > 0 ? "افزایش" : comparison.changeRials < 0 ? "کاهش" : "بدون تغییر";
    const percent = comparison.changePercent == null
      ? ""
      : ` (${Math.abs(Math.round(comparison.changePercent)).toLocaleString("fa-IR")}٪)`;
    sentences.push(`${direction} نسبت به ماه قبل: ${Math.abs(comparison.changeRials).toLocaleString("fa-IR")} تومان${percent}.`);
  } else {
    sentences.push("برای مقایسه هزینه‌ای، داده‌ای از ماه قبل ثبت نشده است.");
  }
  const changes = comparison.categories
    .filter((category) => category.changeRials !== 0)
    .sort((a, b) => Math.abs(b.changeRials) - Math.abs(a.changeRials));
  if (changes.length && comparison.previousAvailable) {
    const notable = changes[0];
    sentences.push(
      `${notable.label} بیشترین تغییر را داشته و ${notable.changeRials > 0 ? "افزایش" : "کاهش"} آن ${Math.abs(notable.changeRials).toLocaleString("fa-IR")} تومان است.`,
    );
  }
  const confirmed = recurring.filter((item) => item.decision?.status === "confirmed");
  if (confirmed.length) {
    const examples = confirmed
      .slice(0, 2)
      .map((item) => `${item.decision?.title ?? item.title} (${item.frequency === "weekly" ? "هفتگی" : "ماهانه"}، ${item.estimatedRials.toLocaleString("fa-IR")} تومان در هر نوبت)`)
      .join(" و ");
    sentences.push(`${confirmed.length.toLocaleString("fa-IR")} هزینهٔ تکرارشونده تأیید شده است${examples ? `؛ از جمله ${examples}` : ""}.`);
  }
  const highestPrivate = [...privateByMember].sort((a, b) => b.rials - a.rials)[0];
  if (highestPrivate) {
    sentences.push(`بیشترین هزینهٔ خصوصی ثبت‌شده برای ${highestPrivate.title} است (${Math.round(highestPrivate.share * 100).toLocaleString("fa-IR")}٪ از هزینه‌های خصوصی).`);
  }
  if (sharedRials > 0) {
    sentences.push(`هزینه‌های مشترک خانواده جداگانه ${sharedRials.toLocaleString("fa-IR")} تومان است و بین اعضا تقسیم نشده است.`);
  }
  return sentences.join(" ");
}

export type ExpenseInsight = {
  key: string;
  title: string;
  amount: number;
  detail: string;
  changeRials: number | null;
  transactionIds: string[];
};

export function topExpenseInsights(
  transactions: Tx[],
  categories: Board["categories"],
  decisions: RecurringExpenseDecision[],
  jy: number,
  jm: number,
  limit = 3,
): ExpenseInsight[] {
  const currentTx = transactions.filter(
    (tx) => tx.kind === "expense" && inJalaliMonth(tx.date, jy, jm),
  );
  const recurring = detectRecurringExpenses(transactions, decisions).filter(
    (item) => item.decision?.status === "confirmed",
  );
  const recurringByTx = new Map<string, RecurringCandidate>();
  for (const item of recurring) {
    for (const id of item.transactionIds) recurringByTx.set(id, item);
  }
  const used = new Set<string>();
  const insights: ExpenseInsight[] = [];
  const previousMonth = shiftJalaliMonth(jy, jm, -1);
  const recurrenceSums = new Map<string, { candidate: RecurringCandidate; amount: number; previous: number; ids: string[] }>();
  for (const tx of transactions) {
    const item = recurringByTx.get(tx.id);
    if (!item) continue;
    const row = recurrenceSums.get(item.signature) ?? { candidate: item, amount: 0, previous: 0, ids: [] };
    if (inJalaliMonth(tx.date, jy, jm)) {
      row.amount += tx.rials;
      row.ids.push(tx.id);
    } else if (inJalaliMonth(tx.date, previousMonth.jy, previousMonth.jm)) {
      row.previous += tx.rials;
    }
    recurrenceSums.set(item.signature, row);
    used.add(tx.id);
  }
  for (const [signature, row] of recurrenceSums) {
    if (!row.amount) continue;
    insights.push({
      key: `recurring:${signature}`,
      title: row.candidate.decision?.title ?? row.candidate.title,
      amount: row.amount,
      detail: row.candidate.frequency === "weekly" ? "هزینهٔ تکرارشونده · هفتگی" : "هزینهٔ تکرارشونده · ماهانه",
      changeRials: row.previous > 0 ? row.amount - row.previous : null,
      transactionIds: row.ids,
    });
  }
  const currentByCategory = new Map<string, Tx[]>();
  const previousByCategory = new Map<string, number>();
  for (const tx of currentTx) {
    if (used.has(tx.id)) continue;
    const rows = currentByCategory.get(tx.category) ?? [];
    rows.push(tx);
    currentByCategory.set(tx.category, rows);
  }
  for (const tx of transactions) {
    if (
      tx.kind === "expense" &&
      !used.has(tx.id) &&
      inJalaliMonth(tx.date, previousMonth.jy, previousMonth.jm)
    ) {
      previousByCategory.set(tx.category, (previousByCategory.get(tx.category) ?? 0) + tx.rials);
    }
  }
  for (const [category, rows] of currentByCategory) {
    const amount = rows.reduce((total, tx) => total + tx.rials, 0);
    const previous = previousByCategory.get(category) ?? 0;
    insights.push({
      key: `category:${category}`,
      title: categoryLabel(category, categories),
      amount,
      detail: `${rows.length.toLocaleString("fa-IR")} هزینهٔ ثبت‌شده`,
      changeRials: previous > 0 ? amount - previous : null,
      transactionIds: rows.map((tx) => tx.id),
    });
  }
  const score = (item: ExpenseInsight) => item.amount + Math.max(0, item.changeRials ?? 0) * 0.5;
  return insights
    .sort((a, b) => score(b) - score(a) || b.amount - a.amount)
    .slice(0, Math.max(0, limit));
}

