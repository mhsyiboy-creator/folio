import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import type { Sql } from "@/lib/db";
import { formatFeedbackTimestamp } from "@/lib/budget/feedback-time";
import { gregorianIso } from "@/lib/budget/jalali";
import { detectRecurringExpenses } from "@/lib/budget/insights";
import {
  canAssignChecklistTask,
  canManageChecklistAssignments,
  canRequestPocketMoney,
} from "@/lib/budget/access";
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  builtinTags,
  canSeeAllowance,
  canSeeInstallment,
  normalizeTag,
  resolveVisibility,
  type ApprovalRequest,
  type ApprovalRequestPayload,
  type ApprovalRequestType,
  type ApprovalStatus,
  type Board,
  type FeedbackNote,
  type Generation,
  type Installment,
  type Kind,
  type Member,
  type Role,
  type RecurringDecisionStatus,
  type RecurringFrequency,
  type Tx,
  type Visibility,
} from "@/lib/budget/model";

type MemberDb = {
  id: string;
  household_id: string;
  user_id: string | null;
  title: string;
  role: string;
  generation: string;
  is_admin: boolean;
};

async function sql() {
  const { getSql } = await import("@/lib/db");
  return getSql();
}

function asNum(v: unknown) {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : 0;
}

function asDate(v: unknown) {
  if (typeof v === "string") return v.slice(0, 10);
  if (v instanceof Date) {
    const y = v.getUTCFullYear();
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    const d = String(v.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(v).slice(0, 10);
}

async function syncAllowancePaymentTransaction(
  db: Sql,
  input: { allowanceId: string; childId: string; householdId: string; jy: number; jm: number; rials: number; note: string; payerTitle: string },
) {
  const id = `pocketpay:${input.allowanceId}:${input.jy}:${input.jm}`;
  const note = [`واریز پول توجیبی از ${input.payerTitle}`, input.note].filter(Boolean).join(" · ").slice(0, 140);
  await db`
    insert into transactions
      (id, household_id, member_id, kind, rials, category, note, gdate, expense_owner_member_id)
    values
      (${id}, ${input.householdId}, ${input.childId}, 'income', ${input.rials}, 'gift', ${note}, ${gregorianIso(input.jy, input.jm, 1)}, ${input.childId})
    on conflict (id) do update set
      household_id = excluded.household_id,
      member_id = excluded.member_id,
      kind = excluded.kind,
      rials = excluded.rials,
      category = excluded.category,
      note = excluded.note,
      gdate = excluded.gdate,
      expense_owner_member_id = excluded.expense_owner_member_id
    where transactions.id = ${id}
      and transactions.note like 'واریز پول توجیبی از %'
  `;
}

function inviteCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

async function freshCode(db: Sql) {
  for (let i = 0; i < 6; i += 1) {
    const code = inviteCode();
    const hit = await db<{ id: string }>`select id from households where invite_code = ${code} limit 1`;
    if (!hit[0]) return code;
  }
  return crypto.randomUUID().slice(0, 8).toUpperCase();
}

async function findMe(db: Sql, userId: string) {
  const rows = await db<MemberDb>`
    select id, household_id, user_id, title, role, generation, is_admin
    from members
    where user_id = ${userId}
    limit 1
  `;
  return rows[0] ?? null;
}

function asGeneration(value: string | null | undefined): Generation {
  return value === "child" ? "child" : "parent";
}

function asVisibility(value: string | null | undefined): Visibility {
  if (value === "public" || value === "private" || value === "parents") return value;
  return "parents";
}

async function snapshot(db: Sql, userId: string): Promise<Board> {
  const me = await findMe(db, userId);
  if (!me) throw new Error("خانواده پیدا نشد");
  const homes = await db<{ id: string; name: string; invite_code: string }>`
    select id, name, invite_code from households where id = ${me.household_id} limit 1
  `;
  const home = homes[0];
  if (!home) throw new Error("خانواده پیدا نشد");
  const memberRows = await db<MemberDb>`
    select id, household_id, user_id, title, role, generation, is_admin
    from members
    where household_id = ${me.household_id}
    order by case when is_admin then 0 when generation = 'parent' then 1 else 2 end, created_at
  `;
  const txRows = await db<{
    id: string;
    member_id: string;
    kind: string;
    rials: unknown;
    category: string;
    note: string;
    gdate: unknown;
    expense_owner_member_id: string | null;
    payer_member_id: string | null;
  }>`
    select id, member_id, kind, rials, category, note, gdate, expense_owner_member_id, payer_member_id
    from transactions
    where household_id = ${me.household_id}
    order by gdate desc, created_at desc
  `;
  const recurringRows = await db<{
    signature: string;
    status: string;
    title: string;
    frequency: string;
    expected_rials: unknown;
    category: string;
    owner_member_id: string | null;
  }>`
    select signature, status, title, frequency, expected_rials, category, owner_member_id
    from recurring_expense_decisions
    where household_id = ${me.household_id}
    order by updated_at desc
  `;
  const instRows = await db<{
    id: string;
    member_id: string;
    title: string;
    monthly_rials: unknown;
    total_count: unknown;
    paid_count: unknown;
    start_jy: unknown;
    start_jm: unknown;
    note: string;
    visibility: string | null;
  }>`
    select id, member_id, title, monthly_rials, total_count, paid_count, start_jy, start_jm, note, visibility
    from installments
    where household_id = ${me.household_id}
    order by created_at
  `;
  const goals = await db<{ name: string; target_rials: unknown }>`
    select name, target_rials from goals where household_id = ${me.household_id} limit 1
  `;
  const categoryRows = await db<{ id: string; kind: string; label: string; hashtag: string }>`
    select id, kind, label, hashtag from categories
    where household_id = ${me.household_id}
    order by label
  `;
  const allowanceRows = await db<{ id: string; child_id: string; monthly_rials: unknown; note: string }>`
    select id, child_id, monthly_rials, note from allowances
    where household_id = ${me.household_id}
    order by created_at
  `;
  const paymentRows = await db<{
    id: string;
    allowance_id: string;
    child_id: string;
    jy: unknown;
    jm: unknown;
    rials: unknown;
    note: string;
  }>`
    select p.id, p.allowance_id, a.child_id, p.jy, p.jm, p.rials, p.note
    from allowance_payments p
    join allowances a on a.id = p.allowance_id
    where p.household_id = ${me.household_id}
    order by p.jy desc, p.jm desc
  `;
  const taskRows = me.is_admin || me.role === "parent"
    ? await db<{ id: string; title: string; member_id: string; created_by: string; jy: unknown; jm: unknown }>`
        select id, title, member_id, created_by, jy, jm
        from checklist_tasks
        where household_id = ${me.household_id}
        order by created_at desc
        limit 200
      `
    : await db<{ id: string; title: string; member_id: string; created_by: string; jy: unknown; jm: unknown }>`
        select id, title, member_id, created_by, jy, jm
        from checklist_tasks
        where household_id = ${me.household_id} and member_id = ${me.id}
        order by created_at desc
        limit 100
      `;
  const members: Member[] = memberRows.map((row) => ({
    id: row.id,
    title: row.title,
    role: row.role === "parent" ? "parent" : "member",
    generation: asGeneration(row.generation),
    isAdmin: Boolean(row.is_admin),
    linked: row.user_id != null,
    isMe: row.user_id === userId,
  }));
  const viewer = { id: me.id, generation: asGeneration(me.generation) };
  const transactions: Tx[] = txRows.map((row) => ({
    id: row.id,
    memberId: row.member_id,
    payerMemberId: row.payer_member_id,
    expenseOwnerMemberId: row.expense_owner_member_id,
    kind: row.kind === "income" ? "income" : "expense",
    rials: asNum(row.rials),
    category: row.category,
    note: row.note ?? "",
    date: asDate(row.gdate),
  }));
  const installments: Installment[] = instRows
    .map((row) => ({
      id: row.id,
      memberId: row.member_id,
      title: row.title,
      monthlyRials: asNum(row.monthly_rials),
      totalCount: asNum(row.total_count),
      paidCount: asNum(row.paid_count),
      startJy: asNum(row.start_jy),
      startJm: asNum(row.start_jm),
      note: row.note ?? "",
      visibility: asVisibility(row.visibility),
    }))
    .filter((row) => canSeeInstallment(viewer, row, members));
  const allowances = allowanceRows
    .filter((row) => canSeeAllowance(viewer, row.child_id))
    .map((row) => ({
      id: row.id,
      childId: row.child_id,
      monthlyRials: asNum(row.monthly_rials),
      note: row.note ?? "",
    }));
  const visibleAllowanceIds = new Set(allowances.map((row) => row.id));
  const isParentViewer = me.role === "parent" || me.generation === "parent";
  const reqRows = me.is_admin
    ? await db<{
        id: string;
        requester_member_id: string;
        recipient_member_id: string | null;
        requester_title: string;
        request_type: string;
        payload: string;
        status: string;
        created_at: unknown;
        reviewed_at: unknown;
      }>`
        select r.id, r.requester_member_id, r.recipient_member_id, m.title as requester_title, r.request_type, r.payload, r.status, r.created_at, r.reviewed_at
        from approval_requests r
        join members m on m.id = r.requester_member_id
        where r.household_id = ${me.household_id}
        order by case when r.status = 'pending' then 0 else 1 end, r.created_at desc
        limit 50
      `
    : isParentViewer
      ? await db<{
          id: string;
          requester_member_id: string;
          recipient_member_id: string | null;
          requester_title: string;
          request_type: string;
          payload: string;
          status: string;
          created_at: unknown;
          reviewed_at: unknown;
        }>`
          select r.id, r.requester_member_id, r.recipient_member_id, m.title as requester_title, r.request_type, r.payload, r.status, r.created_at, r.reviewed_at
          from approval_requests r
          join members m on m.id = r.requester_member_id
          where r.household_id = ${me.household_id}
            and (r.requester_member_id = ${me.id} or r.request_type = 'allowance_request' or r.recipient_member_id = ${me.id})
          order by case when r.status = 'pending' then 0 else 1 end, r.created_at desc
          limit 40
        `
      : await db<{
          id: string;
          requester_member_id: string;
          recipient_member_id: string | null;
          requester_title: string;
          request_type: string;
          payload: string;
          status: string;
          created_at: unknown;
          reviewed_at: unknown;
        }>`
          select r.id, r.requester_member_id, r.recipient_member_id, m.title as requester_title, r.request_type, r.payload, r.status, r.created_at, r.reviewed_at
          from approval_requests r
          join members m on m.id = r.requester_member_id
          where r.household_id = ${me.household_id}
            and (r.requester_member_id = ${me.id} or r.recipient_member_id = ${me.id})
          order by r.created_at desc
          limit 25
        `;
  const approvalRequests: ApprovalRequest[] = reqRows.map((row) => {
    let parsedPayload: ApprovalRequestPayload = {};
    try {
      parsedPayload = JSON.parse(row.payload) as ApprovalRequestPayload;
    } catch {
      parsedPayload = {};
    }
    return {
      id: row.id,
      requesterMemberId: row.requester_member_id,
      recipientMemberId: row.recipient_member_id,
      requesterTitle: row.requester_title,
      requestType: row.request_type as ApprovalRequestType,
      payload: parsedPayload,
      status: row.status as ApprovalStatus,
      createdAt: asDate(row.created_at),
      reviewedAt: row.reviewed_at ? asDate(row.reviewed_at) : null,
    };
  });
  return {
    household: { id: home.id, name: home.name, inviteCode: home.invite_code },
    me: {
      id: me.id,
      role: me.role === "parent" ? "parent" : "member",
      title: me.title,
      generation: viewer.generation,
      isAdmin: Boolean(me.is_admin),
    },
    members,
    transactions,
    recurringExpenseDecisions: recurringRows.map((row) => ({
      signature: row.signature,
      status: row.status === "dismissed" ? "dismissed" : "confirmed",
      title: row.title,
      frequency: row.frequency === "weekly" ? "weekly" : "monthly",
      expectedRials: asNum(row.expected_rials),
      category: row.category,
      ownerMemberId: row.owner_member_id,
    })),
    installments,
    categories: categoryRows.map((row) => ({
      id: row.id,
      kind: row.kind === "income" ? "income" : "expense",
      label: row.label,
      hashtag: row.hashtag,
    })),
    allowances,
    checklistTasks: taskRows.map((row) => ({
      id: row.id,
      title: row.title,
      memberId: row.member_id,
      createdBy: row.created_by,
      jy: asNum(row.jy),
      jm: asNum(row.jm),
    })),
    allowancePayments: paymentRows
      .filter((row) => visibleAllowanceIds.has(row.allowance_id))
      .map((row) => ({
        id: row.id,
        allowanceId: row.allowance_id,
        childId: row.child_id,
        jy: asNum(row.jy),
        jm: asNum(row.jm),
        rials: asNum(row.rials),
        note: row.note ?? "",
      })),
    goal: {
      name: goals[0]?.name ?? "",
      targetRials: asNum(goals[0]?.target_rials ?? 0),
    },
    approvalRequests,
  };
}

async function mustMe(db: Sql, userId: string) {
  const me = await findMe(db, userId);
  if (!me) throw new Error("اول دفتر خانواده را بسازید");
  return me;
}

function assertParent(me: MemberDb) {
  if (me.role !== "parent" && !me.is_admin) throw new Error("فقط سرپرست می‌تواند این کار را انجام دهد");
}

function assertAdmin(me: MemberDb) {
  if (!me.is_admin) throw new Error("فقط ادمین می‌تواند این کار را انجام دهد");
}

async function memberInHome(db: Sql, householdId: string, memberId: string) {
  const rows = await db<{ id: string; generation: string }>`
    select id, generation from members where id = ${memberId} and household_id = ${householdId} limit 1
  `;
  if (!rows[0]) throw new Error("این عضو در خانواده نیست");
  return rows[0];
}

async function assertCategory(db: Sql, householdId: string, kind: Kind, category: string) {
  const list = kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  if (list.some((c) => c.id === category)) return;
  const rows = await db<{ id: string }>`
    select id from categories
    where id = ${category} and household_id = ${householdId} and kind = ${kind}
    limit 1
  `;
  if (!rows[0]) throw new Error("دسته نامعتبر است");
}

function assertIsoDate(date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error("تاریخ نامعتبر است");
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    throw new Error("تاریخ نامعتبر است");
  }
}

type TxInput = {
  id?: string;
  kind: Kind;
  rials: number;
  category: string;
  note: string;
  date: string;
  memberId: string;
  payerMemberId?: string | null;
  expenseOwnerMemberId: string | null;
};

function parseTx(input: unknown): TxInput {
  if (!input || typeof input !== "object") throw new Error("ورودی نامعتبر است");
  const v = input as Omit<TxInput, "expenseOwnerMemberId"> & { expenseOwnerMemberId?: string | null };
  if (v.kind !== "income" && v.kind !== "expense") throw new Error("نوع تراکنش نامعتبر است");
  if (!Number.isSafeInteger(v.rials) || v.rials <= 0 || v.rials > 1_000_000_000_000_000) {
    throw new Error("مبلغ نامعتبر است");
  }
  if (typeof v.category !== "string" || !v.category) throw new Error("دسته نامعتبر است");
  if (typeof v.note !== "string" || v.note.trim().length > 140) throw new Error("یادداشت خیلی بلند است");
  if (typeof v.date !== "string") throw new Error("تاریخ نامعتبر است");
  if (typeof v.memberId !== "string" || !v.memberId) throw new Error("عضو را انتخاب کنید");
  assertIsoDate(v.date);
  return {
    id: typeof v.id === "string" ? v.id : undefined,
    kind: v.kind,
    rials: v.rials,
    category: v.category,
    note: v.note.trim(),
    date: v.date,
    memberId: v.memberId,
    payerMemberId: v.kind === "expense" && typeof v.payerMemberId === "string" ? v.payerMemberId : null,
    expenseOwnerMemberId:
      v.kind === "expense"
        ? typeof v.expenseOwnerMemberId === "string"
          ? v.expenseOwnerMemberId
          : v.expenseOwnerMemberId === null
            ? null
            : v.memberId
        : null,
  };
}

type InstInput = {
  id?: string;
  memberId: string;
  title: string;
  monthlyRials: number;
  totalCount: number;
  paidCount: number;
  startJy: number;
  startJm: number;
  note: string;
  visibility: Visibility;
};

function parseInst(input: unknown): InstInput {
  if (!input || typeof input !== "object") throw new Error("ورودی نامعتبر است");
  const v = input as InstInput;
  const title = typeof v.title === "string" ? v.title.trim() : "";
  if (title.length < 2 || title.length > 40) throw new Error("عنوان قسط را کوتاه و روشن بنویسید");
  if (!Number.isSafeInteger(v.monthlyRials) || v.monthlyRials <= 0) throw new Error("مبلغ قسط نامعتبر است");
  if (!Number.isSafeInteger(v.totalCount) || v.totalCount < 1 || v.totalCount > 360) {
    throw new Error("تعداد ماه‌ها نامعتبر است");
  }
  if (!Number.isSafeInteger(v.paidCount) || v.paidCount < 0 || v.paidCount > v.totalCount) {
    throw new Error("تعداد پرداخت‌شده نامعتبر است");
  }
  if (!Number.isSafeInteger(v.startJy) || v.startJy < 1300 || v.startJy > 1500) throw new Error("سال شروع نامعتبر است");
  if (!Number.isSafeInteger(v.startJm) || v.startJm < 1 || v.startJm > 12) throw new Error("ماه شروع نامعتبر است");
  if (typeof v.memberId !== "string" || !v.memberId) throw new Error("عضو را انتخاب کنید");
  if (typeof v.note !== "string" || v.note.trim().length > 140) throw new Error("یادداشت خیلی بلند است");
  const visibility: Visibility = v.visibility === "public" ? "public" : v.visibility === "parents" ? "parents" : "private";
  return {
    id: typeof v.id === "string" ? v.id : undefined,
    memberId: v.memberId,
    title,
    monthlyRials: v.monthlyRials,
    totalCount: v.totalCount,
    paidCount: v.paidCount,
    startJy: v.startJy,
    startJm: v.startJm,
    note: v.note.trim(),
    visibility,
  };
}

async function openHousehold(db: Sql, userId: string) {
  const anyAdmin = await db<{ id: string }>`select id from members where is_admin = true limit 1`;
  const existing = await findMe(db, userId);
  if (existing) {
    if (!anyAdmin[0]) {
      const firstMember = await db<{ id: string }>`
        select id from members where user_id is not null order by created_at asc limit 1
      `;
      const targetId = firstMember[0]?.id ?? existing.id;
      await db`update members set is_admin = true, role = 'parent' where id = ${targetId}`;
    }
    return snapshot(db, userId);
  }
  const isFirstAdmin = !anyAdmin[0];
  const householdId = crypto.randomUUID();
  const parentId = crypto.randomUUID();
  const code = await freshCode(db);
  await db`
    insert into households (id, name, invite_code, created_by)
    values (${householdId}, ${"خانواده من"}, ${code}, ${userId})
  `;
  await db`
    insert into members (id, household_id, user_id, title, role, generation, is_admin)
    values (${parentId}, ${householdId}, ${userId}, ${isFirstAdmin ? "ادمین" : "سرپرست"}, ${"parent"}, ${"parent"}, ${isFirstAdmin})
  `;
  return snapshot(db, userId);
}

export const loadBoard = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const db = await sql();
    return openHousehold(db, context.userId);
  });

export const loadAdminFeedback = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    if (!me.is_admin) throw new Error("فقط ادمین می‌تواند بازخوردها را ببیند");
    const rows = await db<{
      id: string;
      sender_title: string;
      household_name: string;
      message: string;
      created_at: unknown;
    }>`
      select f.id, m.title as sender_title, h.name as household_name, f.message, f.created_at
      from app_feedback f
      join members m on m.id = f.member_id
      join households h on h.id = f.household_id
      order by f.created_at desc
      limit 100
    `;
    return rows.map((row): FeedbackNote => ({
      id: row.id,
      senderTitle: row.sender_title,
      householdName: row.household_name,
      message: row.message,
      createdAt: formatFeedbackTimestamp(row.created_at),
    }));
  });

export const addTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseTx)
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const memberId = me.role === "parent" ? data.memberId : me.id;
    const payerMemberId = data.kind === "expense" ? data.payerMemberId : null;
    await memberInHome(db, me.household_id, memberId);
    if (payerMemberId) {
      await memberInHome(db, me.household_id, payerMemberId);
      if (me.role !== "parent" && payerMemberId !== me.id) {
        throw new Error("فقط سرپرست می‌تواند پرداخت‌کنندهٔ دیگری را انتخاب کند");
      }
    }
    if (data.expenseOwnerMemberId) {
      await memberInHome(db, me.household_id, data.expenseOwnerMemberId);
      if (me.role !== "parent" && data.expenseOwnerMemberId !== me.id) {
        throw new Error("هزینهٔ خصوصی را فقط به نام خودتان ثبت کنید");
      }
    }
    await assertCategory(db, me.household_id, data.kind, data.category);
    await db`
      insert into transactions
        (id, household_id, member_id, payer_member_id, kind, rials, category, note, gdate, expense_owner_member_id)
      values
        (${crypto.randomUUID()}, ${me.household_id}, ${memberId}, ${payerMemberId}, ${data.kind}, ${data.rials}, ${data.category}, ${data.note}, ${data.date}, ${data.expenseOwnerMemberId})
    `;
    return snapshot(db, context.userId);
  });

export const updateTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseTx)
  .handler(async ({ context, data }) => {
    if (!data.id) throw new Error("تراکنش پیدا نشد");
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const rows = await db<{
      id: string;
      member_id: string;
      household_id: string;
      payer_member_id: string | null;
    }>`
      select id, member_id, household_id, payer_member_id from transactions where id = ${data.id} limit 1
    `;
    const row = rows[0];
    if (!row || row.household_id !== me.household_id) throw new Error("تراکنش پیدا نشد");
    if (me.role !== "parent" && row.member_id !== me.id) throw new Error("اجازه ویرایش این تراکنش را ندارید");
    const memberId = me.role === "parent" ? data.memberId : row.member_id;
    const payerMemberId = data.kind === "expense"
      ? me.role === "parent" ? data.payerMemberId : row.payer_member_id
      : null;
    await memberInHome(db, me.household_id, memberId);
    if (payerMemberId) await memberInHome(db, me.household_id, payerMemberId);
    if (data.expenseOwnerMemberId) {
      await memberInHome(db, me.household_id, data.expenseOwnerMemberId);
      if (me.role !== "parent" && data.expenseOwnerMemberId !== me.id) {
        throw new Error("هزینهٔ خصوصی را فقط به نام خودتان ثبت کنید");
      }
    }
    await assertCategory(db, me.household_id, data.kind, data.category);
    await db`
      update transactions
      set member_id = ${memberId}, kind = ${data.kind}, rials = ${data.rials},
          category = ${data.category}, note = ${data.note}, gdate = ${data.date},
          expense_owner_member_id = ${data.expenseOwnerMemberId}, payer_member_id = ${payerMemberId}
      where id = ${data.id} and household_id = ${me.household_id}
    `;
    return snapshot(db, context.userId);
  });

type RecurringDecisionInput = {
  signature: string;
  status: RecurringDecisionStatus;
  title: string;
  frequency: RecurringFrequency;
  expectedRials: number;
};

function parseRecurringDecision(input: unknown): RecurringDecisionInput {
  if (!input || typeof input !== "object") throw new Error("ورودی نامعتبر است");
  const value = input as RecurringDecisionInput;
  const title = typeof value.title === "string" ? value.title.trim() : "";
  if (typeof value.signature !== "string" || value.signature.length < 3 || value.signature.length > 500) {
    throw new Error("هزینهٔ تکرارشونده پیدا نشد");
  }
  if (value.status !== "confirmed" && value.status !== "dismissed") throw new Error("وضعیت نامعتبر است");
  if (value.frequency !== "weekly" && value.frequency !== "monthly") throw new Error("بازه نامعتبر است");
  if (title.length < 2 || title.length > 80) throw new Error("عنوان هزینه را کوتاه بنویسید");
  if (!Number.isSafeInteger(value.expectedRials) || value.expectedRials <= 0) throw new Error("مبلغ نامعتبر است");
  return {
    signature: value.signature,
    status: value.status,
    title,
    frequency: value.frequency,
    expectedRials: value.expectedRials,
  };
}

export const saveRecurringExpenseDecision = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseRecurringDecision)
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const [existing] = await db<{
      category: string;
      owner_member_id: string | null;
    }>`
      select category, owner_member_id from recurring_expense_decisions
      where household_id = ${me.household_id} and signature = ${data.signature}
      limit 1
    `;
    const board = await snapshot(db, context.userId);
    const candidate = detectRecurringExpenses(board.transactions, board.recurringExpenseDecisions)
      .find((item) => item.signature === data.signature);
    if (!existing && !candidate) throw new Error("این هزینه دیگر نامزد تکرارشونده نیست");
    const category = candidate?.category ?? existing?.category;
    const ownerMemberId = candidate ? candidate.ownerMemberId : existing?.owner_member_id ?? null;
    if (!category) throw new Error("دستهٔ هزینه پیدا نشد");
    if (ownerMemberId) await memberInHome(db, me.household_id, ownerMemberId);
    await db`
      insert into recurring_expense_decisions
        (id, household_id, signature, status, title, frequency, expected_rials, category, owner_member_id)
      values
        (${crypto.randomUUID()}, ${me.household_id}, ${data.signature}, ${data.status}, ${data.title},
         ${data.frequency}, ${data.expectedRials}, ${category}, ${ownerMemberId})
      on conflict (household_id, signature) do update set
        status = excluded.status,
        title = excluded.title,
        frequency = excluded.frequency,
        expected_rials = excluded.expected_rials,
        category = excluded.category,
        owner_member_id = excluded.owner_member_id,
        updated_at = now()
    `;
    return snapshot(db, context.userId);
  });

export const deleteTransaction = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("تراکنش پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const rows = await db<{ member_id: string; household_id: string }>`
      select member_id, household_id from transactions where id = ${id} limit 1
    `;
    const row = rows[0];
    if (!row || row.household_id !== me.household_id) throw new Error("تراکنش پیدا نشد");
    if (me.role !== "parent" && row.member_id !== me.id) throw new Error("اجازه حذف این تراکنش را ندارید");
    await db`delete from transactions where id = ${id} and household_id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

async function canTouchMember(db: Sql, me: MemberDb, memberId: string) {
  if (me.role === "parent") return memberInHome(db, me.household_id, memberId);
  if (memberId !== me.id) throw new Error("فقط قسط خودتان را می‌توانید ثبت کنید");
  return memberInHome(db, me.household_id, memberId);
}

async function visibleInstallment(db: Sql, me: MemberDb, id: string) {
  const rows = await db<{ member_id: string; household_id: string; visibility: string | null }>`
    select member_id, household_id, visibility from installments where id = ${id} limit 1
  `;
  const row = rows[0];
  if (!row || row.household_id !== me.household_id) throw new Error("قسط پیدا نشد");
  const owner = await memberInHome(db, me.household_id, row.member_id);
  const allowed = canSeeInstallment(
    { id: me.id, generation: asGeneration(me.generation) },
    { memberId: row.member_id, visibility: asVisibility(row.visibility) },
    [{ id: owner.id, generation: asGeneration(owner.generation) }],
  );
  if (!allowed) throw new Error("این قسط برای شما پیدا نیست");
  if (me.role !== "parent" && row.member_id !== me.id) throw new Error("اجازه تغییر این قسط را ندارید");
  return row;
}

export const addInstallment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInst)
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const owner = await canTouchMember(db, me, data.memberId);
    const visibility = resolveVisibility(asGeneration(owner.generation), data.visibility);
    await db`
      insert into installments
        (id, household_id, member_id, title, monthly_rials, total_count, paid_count, start_jy, start_jm, note, visibility)
      values
        (${crypto.randomUUID()}, ${me.household_id}, ${owner.id}, ${data.title}, ${data.monthlyRials}, ${data.totalCount}, ${data.paidCount}, ${data.startJy}, ${data.startJm}, ${data.note}, ${visibility})
    `;
    return snapshot(db, context.userId);
  });

export const updateInstallment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInst)
  .handler(async ({ context, data }) => {
    if (!data.id) throw new Error("قسط پیدا نشد");
    const db = await sql();
    const me = await mustMe(db, context.userId);
    await visibleInstallment(db, me, data.id);
    const memberId = me.role === "parent" ? data.memberId : me.id;
    const owner = await memberInHome(db, me.household_id, memberId);
    const visibility = resolveVisibility(asGeneration(owner.generation), data.visibility);
    await db`
      update installments
      set member_id = ${owner.id}, title = ${data.title}, monthly_rials = ${data.monthlyRials},
          total_count = ${data.totalCount}, paid_count = ${data.paidCount},
          start_jy = ${data.startJy}, start_jm = ${data.startJm}, note = ${data.note},
          visibility = ${visibility}
      where id = ${data.id} and household_id = ${me.household_id}
    `;
    return snapshot(db, context.userId);
  });

export const deleteInstallment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("قسط پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    await visibleInstallment(db, me, id);
    await db`delete from installments where id = ${id} and household_id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const payInstallment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("قسط پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    await visibleInstallment(db, me, id);
    const rows = await db<{ paid_count: unknown; total_count: unknown }>`
      select paid_count, total_count from installments where id = ${id} limit 1
    `;
    const row = rows[0];
    if (!row) throw new Error("قسط پیدا نشد");
    const paid = asNum(row.paid_count);
    const total = asNum(row.total_count);
    if (paid >= total) throw new Error("این قسط تمام شده است");
    await db`
      update installments set paid_count = ${paid + 1}
      where id = ${id} and household_id = ${me.household_id}
    `;
    return snapshot(db, context.userId);
  });

export const setGoal = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { name: string; targetRials: number }) => {
    const name = input?.name?.trim?.() ?? "";
    if (name.length < 2 || name.length > 40) throw new Error("نام هدف را کوتاه بنویسید");
    if (!Number.isSafeInteger(input.targetRials) || input.targetRials <= 0) throw new Error("مبلغ هدف نامعتبر است");
    return { name, targetRials: input.targetRials };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    await db`
      insert into goals (household_id, name, target_rials)
      values (${me.household_id}, ${data.name}, ${data.targetRials})
      on conflict (household_id) do update set name = ${data.name}, target_rials = ${data.targetRials}
    `;
    return snapshot(db, context.userId);
  });

export const renameHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((name: string) => {
    const next = name?.trim?.() ?? "";
    if (next.length < 2 || next.length > 32) throw new Error("نام خانواده باید کوتاه باشد");
    return next;
  })
  .handler(async ({ context, data: name }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    await db`update households set name = ${name} where id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const addMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; generation: Generation }) => {
    const title = input?.title?.trim?.() ?? "";
    if (title.length < 2 || title.length > 24) throw new Error("عنوان عضو را بنویسید");
    const generation: Generation = input?.generation === "child" ? "child" : "parent";
    return { title, generation };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    await db`
      insert into members (id, household_id, user_id, title, role, generation)
      values (${crypto.randomUUID()}, ${me.household_id}, null, ${data.title}, ${"member"}, ${data.generation})
    `;
    return snapshot(db, context.userId);
  });

export const updateMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; title: string; role: Role; generation: Generation }) => {
    const title = input?.title?.trim?.() ?? "";
    if (!input?.id) throw new Error("عضو پیدا نشد");
    if (title.length < 2 || title.length > 24) throw new Error("عنوان عضو را بنویسید");
    if (input.role !== "parent" && input.role !== "member") throw new Error("نقش نامعتبر است");
    const generation: Generation = input.generation === "child" ? "child" : "parent";
    return { id: input.id, title, role: input.role, generation };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const rows = await db<MemberDb>`
      select id, household_id, user_id, title, role, generation, is_admin from members where id = ${data.id} limit 1
    `;
    const target = rows[0];
    if (!target || target.household_id !== me.household_id) throw new Error("عضو پیدا نشد");
    if (target.is_admin && !me.is_admin) {
      throw new Error("فقط ادمین می‌تواند مشخصات ادمین را تغییر دهد");
    }
    let role: Role = data.role;
    if (!target.user_id) role = "member";
    if (target.is_admin && role !== "parent") {
      throw new Error("ادمین باید دسترسی سرپرست داشته باشد");
    }
    if (role !== target.role || data.generation !== asGeneration(target.generation)) {
      assertAdmin(me);
    }
    if (target.role === "parent" && role !== "parent") {
      const parents = await db<{ id: string }>`
        select id from members
        where household_id = ${me.household_id} and role = 'parent' and user_id is not null
      `;
      if (parents.length <= 1) throw new Error("حداقل یک سرپرست باید بماند");
    }
    await db`
      update members set title = ${data.title}, role = ${role}, generation = ${data.generation}
      where id = ${data.id} and household_id = ${me.household_id}
    `;
    return snapshot(db, context.userId);
  });

export const removeMember = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("عضو پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    if (id === me.id) throw new Error("خودتان را از اینجا حذف نکنید");
    const rows = await db<MemberDb>`
      select id, household_id, user_id, title, role, generation, is_admin from members where id = ${id} limit 1
    `;
    const target = rows[0];
    if (!target || target.household_id !== me.household_id) throw new Error("عضو پیدا نشد");
    if (target.is_admin) throw new Error("ادمین کل را نمی‌توان حذف کرد");
    if (target.role === "parent") {
      const parents = await db<{ id: string }>`
        select id from members where household_id = ${me.household_id} and role = 'parent' and user_id is not null
      `;
      if (parents.length <= 1) throw new Error("آخرین سرپرست را نمی‌توان حذف کرد");
    }
    await db`delete from members where id = ${id} and household_id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const refreshInvite = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const code = await freshCode(db);
    await db`update households set invite_code = ${code} where id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const joinHousehold = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((code: string) => {
    const next = code?.trim?.().toUpperCase() ?? "";
    if (!/^[A-Z0-9]{4,12}$/.test(next)) throw new Error("کد دعوت را درست وارد کنید");
    return next;
  })
  .handler(async ({ context, data: code }) => {
    const db = await sql();
    const homes = await db<{ id: string }>`select id from households where invite_code = ${code} limit 1`;
    const home = homes[0];
    if (!home) throw new Error("کد دعوت پیدا نشد");
    const me = await findMe(db, context.userId);
    if (me?.household_id === home.id) throw new Error("شما همین حالا عضو این خانواده هستید");
    if (me) {
      const others = await db<{ id: string }>`
        select id from members where household_id = ${me.household_id} and id <> ${me.id}
      `;
      if (me.is_admin && others.length > 0) {
        throw new Error("ادمین نمی‌تواند خانواده‌ای که عضو دارد را ترک کند");
      }
      if (me.role === "parent" && others.length > 0) {
        const parents = await db<{ id: string }>`
          select id from members
          where household_id = ${me.household_id} and role = 'parent' and user_id is not null and id <> ${me.id}
        `;
        if (!parents[0]) throw new Error("اول یک سرپرست دیگر تعیین کنید، بعد بپیوندید");
      }
      if (others.length === 0) {
        await db`delete from households where id = ${me.household_id}`;
      } else {
        await db`update members set user_id = null, role = 'member', is_admin = false where id = ${me.id}`;
      }
    }
    const targetAdmin = await db<{ id: string }>`
      select id from members where household_id = ${home.id} and is_admin = true limit 1
    `;
    const keepAdmin = Boolean(me?.is_admin && !targetAdmin[0]);
    await db`
      insert into members (id, household_id, user_id, title, role, generation, is_admin)
      values (${crypto.randomUUID()}, ${home.id}, ${context.userId}, ${keepAdmin ? "ادمین" : "عضو"}, ${keepAdmin ? "parent" : "member"}, ${"parent"}, ${keepAdmin})
    `;
    return snapshot(db, context.userId);
  });

function parseTagInput(input: { kind?: Kind; label?: string; hashtag?: string; id?: string }) {
  const kind: Kind = input?.kind === "income" ? "income" : "expense";
  const label = input?.label?.trim?.() ?? "";
  const hashtag = normalizeTag(input?.hashtag || label);
  if (label.length < 2 || label.length > 24) throw new Error("نام دسته را بنویسید");
  if (hashtag.length < 2) throw new Error("هشتگ معتبر نیست");
  if (builtinTags().some((tag) => tag === hashtag)) throw new Error("این هشتگ برای دسته‌های اصلی رزرو شده است");
  return { id: input?.id, kind, label, hashtag };
}

export const addCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { kind: Kind; label: string; hashtag: string }) => parseTagInput(input))
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const clash = await db<{ id: string }>`
      select id from categories where household_id = ${me.household_id} and hashtag = ${data.hashtag} limit 1
    `;
    if (clash[0]) throw new Error("این هشتگ قبلاً ساخته شده است");
    if (me.is_admin) {
      await db`
        insert into categories (id, household_id, kind, label, hashtag)
        values (${crypto.randomUUID()}, ${me.household_id}, ${data.kind}, ${data.label}, ${data.hashtag})
      `;
    } else {
      await db`
        insert into approval_requests (id, household_id, requester_member_id, request_type, payload, status)
        values (${crypto.randomUUID()}, ${me.household_id}, ${me.id}, ${"category_add"}, ${JSON.stringify(data)}, ${"pending"})
      `;
    }
    return snapshot(db, context.userId);
  });

export const updateCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { id: string; kind: Kind; label: string; hashtag: string }) => {
    if (!input?.id) throw new Error("دسته پیدا نشد");
    return { ...parseTagInput(input), id: input.id };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const rows = await db<{ id: string }>`
      select id from categories where id = ${data.id} and household_id = ${me.household_id} limit 1
    `;
    if (!rows[0]) throw new Error("دسته پیدا نشد");
    const clash = await db<{ id: string }>`
      select id from categories
      where household_id = ${me.household_id} and hashtag = ${data.hashtag} and id <> ${data.id}
      limit 1
    `;
    if (clash[0]) throw new Error("این هشتگ قبلاً ساخته شده است");
    if (me.is_admin) {
      await db`
        update categories set kind = ${data.kind}, label = ${data.label}, hashtag = ${data.hashtag}
        where id = ${data.id} and household_id = ${me.household_id}
      `;
    } else {
      await db`
        insert into approval_requests (id, household_id, requester_member_id, request_type, payload, status)
        values (${crypto.randomUUID()}, ${me.household_id}, ${me.id}, ${"category_update"}, ${JSON.stringify(data)}, ${"pending"})
      `;
    }
    return snapshot(db, context.userId);
  });

export const requestProfileChange = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; role: Role; generation: Generation }) => {
    const title = input?.title?.trim?.() ?? "";
    if (title.length < 2 || title.length > 24) throw new Error("نام باید بین ۲ تا ۲۴ کاراکتر باشد");
    if (input.role !== "parent" && input.role !== "member") throw new Error("نقش نامعتبر است");
    const generation: Generation = input.generation === "child" ? "child" : "parent";
    return { title, role: input.role, generation };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    if (me.is_admin) {
      if (me.role === "parent" && data.role !== "parent") {
        const parents = await db<{ id: string }>`
          select id from members
          where household_id = ${me.household_id} and role = 'parent' and user_id is not null
        `;
        if (parents.length <= 1) throw new Error("حداقل یک سرپرست باید بماند");
      }
      await db`
        update members set title = ${data.title}, role = ${data.role}, generation = ${data.generation}
        where id = ${me.id} and household_id = ${me.household_id}
      `;
    } else {
      await db`
        insert into approval_requests (id, household_id, requester_member_id, request_type, payload, status)
        values (
          ${crypto.randomUUID()},
          ${me.household_id},
          ${me.id},
          ${"member_profile"},
          ${JSON.stringify({ memberId: me.id, title: data.title, role: data.role, generation: data.generation })},
          ${"pending"}
        )
      `;
    }
    return snapshot(db, context.userId);
  });

export const submitFeedback = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { message: string }) => {
    const message = input?.message?.trim?.() ?? "";
    if (message.length < 3 || message.length > 500) {
      throw new Error("پیام باید بین ۳ تا ۵۰۰ نویسه باشد");
    }
    return { message };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    await db`
      insert into app_feedback (id, household_id, member_id, message)
      values (${crypto.randomUUID()}, ${me.household_id}, ${me.id}, ${data.message})
    `;
    return { success: true };
  });

export const reviewApprovalRequest = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { requestId: string; decision: "approve" | "reject" }) => {
    if (!input?.requestId) throw new Error("درخواست پیدا نشد");
    if (input.decision !== "approve" && input.decision !== "reject") throw new Error("تصمیم نامعتبر است");
    return { requestId: input.requestId, decision: input.decision };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const rows = await db<{
      id: string;
      household_id: string;
      requester_member_id: string;
      recipient_member_id: string | null;
      request_type: string;
      payload: string;
      status: string;
    }>`
      select id, household_id, requester_member_id, recipient_member_id, request_type, payload, status
      from approval_requests
      where id = ${data.requestId} and household_id = ${me.household_id}
      limit 1
    `;
    const req = rows[0];
    if (!req) throw new Error("درخواست پیدا نشد");
    if (req.status !== "pending") throw new Error("این درخواست قبلاً بررسی شده است");
    if (req.request_type === "allowance_request") {
      if (
        !me.is_admin &&
        me.role !== "parent" &&
        me.generation !== "parent" &&
        req.recipient_member_id !== me.id
      ) {
        throw new Error("فقط گیرندهٔ درخواست یا سرپرست می‌تواند درخواست پول توجیبی را تایید کند");
      }
    } else {
      assertAdmin(me);
    }

    if (data.decision === "approve") {
      const payload = JSON.parse(req.payload) as ApprovalRequestPayload;
      if (req.request_type === "category_add") {
        const parsed = parseTagInput({ kind: payload.kind, label: payload.label, hashtag: payload.hashtag });
        const clash = await db<{ id: string }>`
          select id from categories where household_id = ${me.household_id} and hashtag = ${parsed.hashtag} limit 1
        `;
        if (clash[0]) throw new Error("این هشتگ قبلاً ساخته شده است");
        await db`
          insert into categories (id, household_id, kind, label, hashtag)
          values (${crypto.randomUUID()}, ${me.household_id}, ${parsed.kind}, ${parsed.label}, ${parsed.hashtag})
        `;
      } else if (req.request_type === "category_update") {
        if (!payload.id) throw new Error("دسته پیدا نشد");
        const parsed = parseTagInput({ kind: payload.kind, label: payload.label, hashtag: payload.hashtag });
        const clash = await db<{ id: string }>`
          select id from categories
          where household_id = ${me.household_id} and hashtag = ${parsed.hashtag} and id <> ${payload.id}
          limit 1
        `;
        if (clash[0]) throw new Error("این هشتگ قبلاً ساخته شده است");
        await db`
          update categories set kind = ${parsed.kind}, label = ${parsed.label}, hashtag = ${parsed.hashtag}
          where id = ${payload.id} and household_id = ${me.household_id}
        `;
      } else if (req.request_type === "member_profile") {
        const title = payload.title?.trim() ?? "";
        if (title.length < 2 || title.length > 24) throw new Error("نام نامعتبر است");
        const role: Role = payload.role === "parent" ? "parent" : "member";
        const generation: Generation = payload.generation === "child" ? "child" : "parent";
        const targetRows = await db<MemberDb>`
          select id, household_id, user_id, title, role, generation, is_admin
          from members
          where id = ${req.requester_member_id} and household_id = ${me.household_id}
          limit 1
        `;
        const target = targetRows[0];
        if (!target) throw new Error("عضو پیدا نشد");
        if (target.role === "parent" && role !== "parent") {
          const parents = await db<{ id: string }>`
            select id from members
            where household_id = ${me.household_id} and role = 'parent' and user_id is not null
          `;
          if (parents.length <= 1) throw new Error("حداقل یک سرپرست باید بماند");
        }
        await db`
          update members set title = ${title}, role = ${role}, generation = ${generation}
          where id = ${req.requester_member_id} and household_id = ${me.household_id}
        `;
      } else if (req.request_type === "allowance_request") {
        const rials = Number(payload.rials);
        const jy = Number(payload.jy);
        const jm = Number(payload.jm);
        const note = (payload.note ?? "").trim();
        if (!Number.isSafeInteger(rials) || rials <= 0) throw new Error("مبلغ پول توجیبی نامعتبر است");
        if (!Number.isSafeInteger(jy) || jy < 1300 || jy > 1500) throw new Error("سال نامعتبر است");
        if (!Number.isSafeInteger(jm) || jm < 1 || jm > 12) throw new Error("ماه نامعتبر است");
        const existingAllowances = await db<{ id: string }>`
          select id from allowances
          where household_id = ${me.household_id} and child_id = ${req.requester_member_id}
          limit 1
        `;
        let allowanceId = existingAllowances[0]?.id;
        if (!allowanceId) {
          allowanceId = crypto.randomUUID();
          await db`
            insert into allowances (id, household_id, child_id, monthly_rials, note)
            values (${allowanceId}, ${me.household_id}, ${req.requester_member_id}, ${rials}, ${note})
          `;
        }
        await db`
          insert into allowance_payments (id, allowance_id, household_id, jy, jm, rials, note)
          values (${crypto.randomUUID()}, ${allowanceId}, ${me.household_id}, ${jy}, ${jm}, ${rials}, ${note})
          on conflict (allowance_id, jy, jm) do update
            set rials = excluded.rials, note = excluded.note
        `;
        await syncAllowancePaymentTransaction(db, {
          allowanceId,
          childId: req.requester_member_id,
          householdId: me.household_id,
          jy,
          jm,
          rials,
          note,
          payerTitle: me.title,
        });
      }
      await db`
        update approval_requests
        set status = 'approved', reviewed_by = ${me.id}, reviewed_at = now()
        where id = ${req.id}
      `;
    } else {
      await db`
        update approval_requests
        set status = 'rejected', reviewed_by = ${me.id}, reviewed_at = now()
        where id = ${req.id}
      `;
    }
    return snapshot(db, context.userId);
  });

export const deleteCategory = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("دسته پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const used = await db<{ id: string }>`
      select id from transactions where household_id = ${me.household_id} and category = ${id} limit 1
    `;
    if (used[0]) throw new Error("این دسته در تراکنش‌ها استفاده شده و حذف نمی‌شود");
    await db`delete from categories where id = ${id} and household_id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const createChecklistTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { title: string; memberId: string; jy: number; jm: number }) => {
    const title = input?.title?.trim?.() ?? "";
    if (title.length < 2 || title.length > 60) throw new Error("عنوان کار باید بین ۲ تا ۶۰ نویسه باشد");
    if (typeof input.memberId !== "string" || !input.memberId) throw new Error("عضو را انتخاب کنید");
    if (!Number.isSafeInteger(input.jy) || input.jy < 1300 || input.jy > 1500) throw new Error("سال نامعتبر است");
    if (!Number.isSafeInteger(input.jm) || input.jm < 1 || input.jm > 12) throw new Error("ماه نامعتبر است");
    return { title, memberId: input.memberId, jy: input.jy, jm: input.jm };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const member = {
      role: me.role === "parent" ? "parent" : "member",
      isAdmin: Boolean(me.is_admin),
    } as const;
    if (!canAssignChecklistTask(member, data.memberId, me.id)) {
      throw new Error("فقط ادمین یا سرپرست می‌تواند کار را به عضو دیگری واگذار کند");
    }
    await memberInHome(db, me.household_id, data.memberId);
    await db`
      insert into checklist_tasks (id, household_id, member_id, created_by, title, jy, jm)
      values (${crypto.randomUUID()}, ${me.household_id}, ${data.memberId}, ${me.id}, ${data.title}, ${data.jy}, ${data.jm})
    `;
    return snapshot(db, context.userId);
  });

export const deleteChecklistTask = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("کار پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    const rows = await db<{ id: string; member_id: string; created_by: string }>`
      select id, member_id, created_by
      from checklist_tasks
      where id = ${id} and household_id = ${me.household_id}
      limit 1
    `;
    const task = rows[0];
    if (!task) throw new Error("کار پیدا نشد");
    const manager = canManageChecklistAssignments({
      role: me.role === "parent" ? "parent" : "member",
      isAdmin: Boolean(me.is_admin),
    });
    if (!manager && (task.member_id !== me.id || task.created_by !== me.id)) {
      throw new Error("فقط سازندهٔ کار یا سرپرست می‌تواند آن را حذف کند");
    }
    await db`delete from checklist_tasks where id = ${task.id} and household_id = ${me.household_id}`;
    return snapshot(db, context.userId);
  });

export const saveAllowance = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { childId: string; monthlyRials: number; note: string }) => {
    const note = input?.note?.trim?.() ?? "";
    if (!input?.childId) throw new Error("فرزند را انتخاب کنید");
    if (!Number.isSafeInteger(input.monthlyRials) || input.monthlyRials <= 0) throw new Error("مبلغ پول تو جیبی نامعتبر است");
    if (note.length > 140) throw new Error("یادداشت خیلی بلند است");
    return { childId: input.childId, monthlyRials: input.monthlyRials, note };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const child = await memberInHome(db, me.household_id, data.childId);
    if (asGeneration(child.generation) !== "child") throw new Error("پول تو جیبی فقط برای فرزند است");
    const existing = await db<{ id: string }>`select id from allowances where child_id = ${child.id} limit 1`;
    if (existing[0]) {
      await db`
        update allowances set monthly_rials = ${data.monthlyRials}, note = ${data.note}
        where id = ${existing[0].id} and household_id = ${me.household_id}
      `;
    } else {
      await db`
        insert into allowances (id, household_id, child_id, monthly_rials, note)
        values (${crypto.randomUUID()}, ${me.household_id}, ${child.id}, ${data.monthlyRials}, ${data.note})
      `;
    }
    return snapshot(db, context.userId);
  });

export const saveAllowancePayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { allowanceId: string; jy: number; jm: number; rials: number; note: string }) => {
    const note = input?.note?.trim?.() ?? "";
    if (!input?.allowanceId) throw new Error("پول تو جیبی پیدا نشد");
    if (!Number.isSafeInteger(input.jy) || input.jy < 1300 || input.jy > 1500) throw new Error("سال نامعتبر است");
    if (!Number.isSafeInteger(input.jm) || input.jm < 1 || input.jm > 12) throw new Error("ماه نامعتبر است");
    if (!Number.isSafeInteger(input.rials) || input.rials <= 0) throw new Error("مبلغ واریز نامعتبر است");
    if (note.length > 140) throw new Error("یادداشت خیلی بلند است");
    return { allowanceId: input.allowanceId, jy: input.jy, jm: input.jm, rials: input.rials, note };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const rows = await db<{ id: string; child_id: string }>`
      select id, child_id from allowances where id = ${data.allowanceId} and household_id = ${me.household_id} limit 1
    `;
    if (!rows[0]) throw new Error("پول تو جیبی پیدا نشد");
    const current = await db<{ id: string }>`
      select id from allowance_payments
      where allowance_id = ${data.allowanceId} and jy = ${data.jy} and jm = ${data.jm}
      limit 1
    `;
    if (current[0]) {
      await db`
        update allowance_payments set rials = ${data.rials}, note = ${data.note}
        where id = ${current[0].id} and household_id = ${me.household_id}
      `;
    } else {
      await db`
        insert into allowance_payments (id, allowance_id, household_id, jy, jm, rials, note)
        values (${crypto.randomUUID()}, ${data.allowanceId}, ${me.household_id}, ${data.jy}, ${data.jm}, ${data.rials}, ${data.note})
      `;
    }
    await syncAllowancePaymentTransaction(db, {
      allowanceId: data.allowanceId,
      childId: rows[0].child_id,
      householdId: me.household_id,
      jy: data.jy,
      jm: data.jm,
      rials: data.rials,
      note: data.note,
      payerTitle: me.title,
    });
    return snapshot(db, context.userId);
  });

export const deleteAllowancePayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((id: string) => {
    if (typeof id !== "string" || !id) throw new Error("واریز پیدا نشد");
    return id;
  })
  .handler(async ({ context, data: id }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    assertParent(me);
    const rows = await db<{ allowance_id: string; jy: number; jm: number }>`
      select allowance_id, jy, jm from allowance_payments
      where id = ${id} and household_id = ${me.household_id}
      limit 1
    `;
    const payment = rows[0];
    if (payment) {
      await db`delete from transactions
        where id = ${`pocketpay:${payment.allowance_id}:${payment.jy}:${payment.jm}`}
          and household_id = ${me.household_id}`;
      await db`delete from allowance_payments where id = ${id} and household_id = ${me.household_id}`;
    }
    return snapshot(db, context.userId);
  });


export const requestAllowancePayment = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: { rials: number; jy: number; jm: number; note: string; recipientMemberId: string }) => {
    if (!Number.isSafeInteger(input?.rials) || input.rials <= 0 || input.rials > 1_000_000_000_000_000) throw new Error("مبلغ پول توجیبی نامعتبر است");
    if (!Number.isSafeInteger(input?.jy) || input.jy < 1300 || input.jy > 1500) throw new Error("سال نامعتبر است");
    if (!Number.isSafeInteger(input?.jm) || input.jm < 1 || input.jm > 12) throw new Error("ماه نامعتبر است");
    const note = typeof input?.note === "string" ? input.note.trim() : "";
    if (note.length > 140) throw new Error("یادداشت خیلی بلند است");
    if (typeof input?.recipientMemberId !== "string" || !input.recipientMemberId) {
      throw new Error("یکی از اعضای خانواده را برای دریافت درخواست انتخاب کنید");
    }
    return { rials: input.rials, jy: input.jy, jm: input.jm, note, recipientMemberId: input.recipientMemberId };
  })
  .handler(async ({ context, data }) => {
    const db = await sql();
    const me = await mustMe(db, context.userId);
    if (!canRequestPocketMoney({
      role: me.role === "parent" ? "parent" : "member",
      generation: asGeneration(me.generation),
      isAdmin: Boolean(me.is_admin),
    })) {
      throw new Error("فقط فرزند می‌تواند درخواست پول توجیبی ثبت کند");
    }
    await memberInHome(db, me.household_id, data.recipientMemberId);
    await db`
      insert into approval_requests (id, household_id, requester_member_id, recipient_member_id, request_type, payload, status)
      values (
        ${crypto.randomUUID()},
        ${me.household_id},
        ${me.id},
        ${data.recipientMemberId},
        ${"allowance_request"},
        ${JSON.stringify({ childId: me.id, rials: data.rials, jy: data.jy, jm: data.jm, note: data.note })},
        ${"pending"}
      )
    `;
    return snapshot(db, context.userId);
  });
