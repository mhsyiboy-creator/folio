import assert from "node:assert/strict";
import test from "node:test";
import {
  buildMonthlyFinancialReport,
  compareMonthlyExpenses,
  detectRecurringExpenses,
  distributeMonthlyExpenses,
  topExpenseInsights,
} from "./insights.ts";
import { belongsToMember, isPublicTransaction } from "./model.ts";
import type { Board, Tx } from "./model.ts";

const members: Board["members"] = [
  { id: "m1", title: "مادر", role: "parent", generation: "parent", isAdmin: false, linked: true, isMe: false },
  { id: "m2", title: "فرزند", role: "member", generation: "child", isAdmin: false, linked: true, isMe: false },
];
const categories: Board["categories"] = [
  { id: "food", kind: "expense", label: "خوراک", hashtag: "خوراک" },
  { id: "bills", kind: "expense", label: "قبض", hashtag: "قبض" },
];

function tx(
  id: string,
  date: string,
  rials: number,
  note = "قبض اینترنت",
  category = "bills",
  expenseOwnerMemberId: string | null = null,
): Tx {
  return {
    id,
    memberId: "m1",
    payerMemberId: "m1",
    expenseOwnerMemberId,
    kind: "expense",
    rials,
    category,
    note,
    date,
  };
}

test("transaction scope distinguishes public, private, and recipient income", () => {
  const shared = tx("shared", "2026-03-22", 100, "مشترک", "food", null);
  const privateExpense = tx("private", "2026-03-22", 100, "شخصی", "food", "m2");
  const allowance = { ...shared, id: "allowance", kind: "income" as const, memberId: "m2", category: "gift" };

  assert.equal(isPublicTransaction(shared), true);
  assert.equal(isPublicTransaction(privateExpense), false);
  assert.equal(belongsToMember(shared, "m1"), false);
  assert.equal(belongsToMember(privateExpense, "m2"), true);
  assert.equal(belongsToMember(privateExpense, "m1"), false);
  assert.equal(belongsToMember(allowance, "m2"), true);
  assert.equal(belongsToMember(allowance, "m1"), false);
});

test("monthly comparison respects Jalali new-year boundaries and missing history", () => {
  const rows = [
    tx("old", "2026-03-20", 100, "هزینه", "food"),
    tx("new", "2026-03-21", 150, "هزینه", "food"),
    { ...tx("income", "2026-03-22", 999, "حقوق", "food"), kind: "income" as const },
  ];
  const comparison = compareMonthlyExpenses(rows, categories, 1405, 1);
  assert.equal(comparison.currentRials, 150);
  assert.equal(comparison.previousRials, 100);
  assert.equal(comparison.changePercent, 50);
  assert.equal(comparison.categories[0].changeRials, 50);

  const emptyHistory = compareMonthlyExpenses([tx("current", "2026-03-21", 75)], categories, 1405, 1);
  assert.equal(emptyHistory.previousAvailable, false);
  assert.equal(emptyHistory.changePercent, null);
});

test("empty current and previous months produce zero totals without a false percentage", () => {
  const comparison = compareMonthlyExpenses([], categories, 1405, 1);
  assert.equal(comparison.currentRials, 0);
  assert.equal(comparison.previousRials, 0);
  assert.equal(comparison.changePercent, null);
  assert.equal(comparison.categories.length, 0);
});

test("recurring detection recognizes stable weekly/monthly series and excludes weak matches", () => {
  const rows = [
    tx("w1", "2026-03-02", 10_000, "سرویس هفتگی"),
    tx("w2", "2026-03-09", 11_000, "سرویس هفتگی"),
    tx("w3", "2026-03-16", 10_500, "سرویس هفتگی"),
    tx("m1", "2026-01-05", 30_000, "اشتراک ماهانه", "food", "m2"),
    tx("m2", "2026-02-05", 29_000, "اشتراک ماهانه", "food", "m2"),
    tx("m3", "2026-03-05", 31_000, "اشتراک ماهانه", "food", "m2"),
    tx("x1", "2026-01-01", 1000, ""),
    tx("x2", "2026-01-08", 1000, ""),
    tx("x3", "2026-01-15", 9000, ""),
  ];
  const detected = detectRecurringExpenses(rows);
  assert.equal(detected.length, 2);
  assert.equal(detected.find((item) => item.title === "سرویس هفتگی")?.frequency, "weekly");
  assert.equal(detected.find((item) => item.title === "اشتراک ماهانه")?.frequency, "monthly");
  assert.equal(detected.find((item) => item.title === "اشتراک ماهانه")?.ownerMemberId, "m2");
});

test("private expenses are allocated by beneficiary while shared expenses remain separate", () => {
  const result = distributeMonthlyExpenses(
    [
      tx("private1", "2026-03-22", 300, "کتاب", "food", "m1"),
      tx("private2", "2026-03-23", 100, "مدرسه", "food", "m2"),
      tx("shared", "2026-03-24", 600, "قبض", "bills", null),
    ],
    members,
    1405,
    1,
  );
  assert.equal(result.privateRials, 400);
  assert.equal(result.sharedRials, 600);
  assert.deepEqual(result.privateExpenses.map((item) => [item.title, item.share]), [["مادر", 0.75], ["فرزند", 0.25]]);
});

test("top expense groups do not count confirmed recurring transactions again in categories", () => {
  const rows = [
    tx("r1", "2026-03-22", 10_000, "اینترنت"),
    tx("r2", "2026-03-29", 10_000, "اینترنت"),
    tx("r3", "2026-04-05", 10_000, "اینترنت"),
    tx("r4", "2026-04-12", 10_000, "اینترنت"),
    tx("f1", "2026-04-15", 50_000, "خرید روزانه", "food"),
    tx("f2", "2026-04-16", 25_000, "خرید دیگر", "food"),
  ];
  const recurring = detectRecurringExpenses(rows);
  const decisions = recurring.map((item) => ({
    signature: item.signature,
    status: "confirmed" as const,
    title: "اینترنت",
    frequency: "weekly" as const,
    expectedRials: 10_000,
    category: item.category,
    ownerMemberId: item.ownerMemberId,
  }));
  const top = topExpenseInsights(rows, categories, decisions, 1405, 1);
  assert.equal(top.length, 2);
  assert.equal(top.find((item) => item.title === "اینترنت")?.amount, 40_000);
  assert.equal(top.find((item) => item.title === "خوراک")?.amount, 75_000);
  assert.equal(new Set(top.flatMap((item) => item.transactionIds)).size, 6);
  const report = buildMonthlyFinancialReport(
    compareMonthlyExpenses(rows, categories, 1405, 1),
    detectRecurringExpenses(rows, decisions),
    [],
    0,
  );
  assert.match(report, /تأیید شده/);
});
