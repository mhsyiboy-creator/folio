import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import {
  buildSearchDocs,
  canSeeAllowance,
  canSeeInstallment,
  normalizeTag,
  resolveVisibility,
  searchDocs,
  type Board,
  type Generation,
  type Member,
} from "./model.ts";

const members: Member[] = [
  { id: "dad", title: "پدر", role: "parent", generation: "parent", isAdmin: false, linked: true, isMe: false },
  { id: "mom", title: "مادر", role: "member", generation: "parent", isAdmin: false, linked: true, isMe: false },
  { id: "kid", title: "پسر", role: "member", generation: "child", isAdmin: false, linked: true, isMe: true },
  { id: "sis", title: "دختر", role: "member", generation: "child", isAdmin: false, linked: false, isMe: false },
];
const parent = { id: "dad", generation: "parent" as Generation };
const mother = { id: "mom", generation: "parent" as Generation };
const child = { id: "kid", generation: "child" as Generation };
const sibling = { id: "sis", generation: "child" as Generation };

test("parent installments stay between parents", () => {
  const inst = { memberId: "dad", visibility: "parents" as const };
  assert.equal(canSeeInstallment(parent, inst, members), true);
  assert.equal(canSeeInstallment(mother, inst, members), true);
  assert.equal(canSeeInstallment(child, inst, members), false);
  assert.equal(resolveVisibility("parent", "public"), "parents");
});

test("a child chooses public or private, and private is only theirs", () => {
  const secret = { memberId: "kid", visibility: "private" as const };
  const shared = { memberId: "kid", visibility: "public" as const };
  assert.equal(canSeeInstallment(child, secret, members), true);
  assert.equal(canSeeInstallment(parent, secret, members), false);
  assert.equal(canSeeInstallment(sibling, secret, members), false);
  assert.equal(canSeeInstallment(parent, shared, members), true);
  assert.equal(canSeeInstallment(sibling, shared, members), true);
  assert.equal(resolveVisibility("child", "public"), "public");
  assert.equal(resolveVisibility("child", "nope"), "private");
});

test("allowance is visible to parents and that child only", () => {
  assert.equal(canSeeAllowance(parent, "kid"), true);
  assert.equal(canSeeAllowance(child, "kid"), true);
  assert.equal(canSeeAllowance(sibling, "kid"), false);
});

test("hashtags find pocket money and my installments", () => {
  const board = {
    me: { id: "kid", role: "member", title: "پسر", generation: "child", isAdmin: false },
    members,
    categories: [{ id: "c1", kind: "expense", label: "مدرسه", hashtag: "مدرسه" }],
    transactions: [
      { id: "t1", memberId: "kid", payerMemberId: "kid", expenseOwnerMemberId: "kid", kind: "expense", rials: 20_000, category: "pocket", note: "تنقلات", date: "2026-12-01" },
    ],
    recurringExpenseDecisions: [],
    installments: [
      { id: "i1", memberId: "kid", title: "گوشی", monthlyRials: 5_000_000, totalCount: 6, paidCount: 1, startJy: 1404, startJm: 1, note: "", visibility: "private" },
    ],
    allowances: [{ id: "a1", childId: "kid", monthlyRials: 2_000_000, note: "جمعه" }],
    allowancePayments: [],
    checklistTasks: [],
    household: { id: "h", name: "خانه", inviteCode: "ABCDE1" },
    goal: { name: "", targetRials: 0 },
    approvalRequests: [],
  } satisfies Board;
  const docs = buildSearchDocs(board);
  const pocket = searchDocs(docs, "#پول-تو-جیبی", "all", "all", "newest");
  assert.ok(pocket.some((hit) => hit.title === "پول تو جیبی"));
  assert.ok(pocket.some((hit) => hit.type === "tx"));
  const mine = searchDocs(docs, "#قسط-های-من", "all", "all", "alpha");
  assert.ok(mine.some((hit) => hit.title === "گوشی"));
  const school = searchDocs(docs, "#مدرسه", "section", "all", "newest");
  assert.equal(school.length, 1);
  assert.equal(normalizeTag("  #پول تو جیبی "), "پول-تو-جیبی");
});

test("migration stores visibility and drops nothing required", async () => {
  const pg = new PGlite();
  await pg.waitReady;
  const files = readdirSync("migrations")
    .filter((name) => name.endsWith(".sql") && name !== "0009_financial_insights.sql" && name !== "0010_expense_payer.sql")
    .sort();
  for (const name of files) {
    await pg.exec(readFileSync(`migrations/${name}`, "utf8"));
  }
  await pg.exec(`
    insert into households (id, name, invite_code, created_by) values ('h', 'خانواده', 'CODE01', 'u1');
    insert into members (id, household_id, user_id, title, role, generation) values
      ('dad', 'h', 'u1', 'پدر', 'parent', 'parent'),
      ('kid', 'h', null, 'پسر', 'member', 'child');
    insert into installments
      (id, household_id, member_id, title, monthly_rials, total_count, paid_count, start_jy, start_jm, note, visibility)
    values
      ('p1', 'h', 'dad', 'وام', 1000, 12, 0, 1404, 1, '', 'parents'),
      ('c1', 'h', 'kid', 'کتاب', 500, 4, 0, 1404, 1, '', 'private');
    insert into categories (id, household_id, kind, label, hashtag) values ('cat', 'h', 'expense', 'مدرسه', 'مدرسه');
    insert into allowances (id, household_id, child_id, monthly_rials, note) values ('al', 'h', 'kid', 2000, 'هفتگی');
    insert into transactions (id, household_id, member_id, kind, rials, category, note, gdate)
      values ('tx-legacy', 'h', 'kid', 'expense', 1250, 'food', 'خوراک', '2026-03-21');
  `);
  await pg.exec(readFileSync("migrations/0009_financial_insights.sql", "utf8"));
  await pg.exec(readFileSync("migrations/0010_expense_payer.sql", "utf8"));
  const rows = await pg.query<{ title: string; visibility: string }>("select title, visibility from installments order by title");
  const titles = rows.rows.map((row) => row.title).sort();
  assert.deepEqual(titles, ["کتاب", "وام"].sort());
  assert.equal(rows.rows.find((row) => row.title === "وام")?.visibility, "parents");
  const tags = await pg.query<{ hashtag: string }>("select hashtag from categories");
  assert.equal(tags.rows[0]?.hashtag, "مدرسه");
  const expenses = await pg.query<{ expense_owner_member_id: string | null }>(
    "select expense_owner_member_id from transactions where id = 'tx-legacy'",
  );
  assert.equal(expenses.rows[0]?.expense_owner_member_id, "kid");
  await pg.exec(`
    insert into transactions (id, household_id, member_id, kind, rials, category, note, gdate, expense_owner_member_id, payer_member_id)
      values ('tx-shared', 'h', 'dad', 'expense', 2500, 'housing', 'خانه', '2026-03-22', null, null);
  `);
  await pg.exec(readFileSync("migrations/0009_financial_insights.sql", "utf8"));
  await pg.exec(readFileSync("migrations/0010_expense_payer.sql", "utf8"));
  const shared = await pg.query<{ expense_owner_member_id: string | null }>(
    "select expense_owner_member_id from transactions where id = 'tx-shared'",
  );
  assert.equal(shared.rows[0]?.expense_owner_member_id, null);
  const payer = await pg.query<{ payer_member_id: string | null }>(
    "select payer_member_id from transactions where id = 'tx-legacy'",
  );
  assert.equal(payer.rows[0]?.payer_member_id, null);
  await pg.close();
});
