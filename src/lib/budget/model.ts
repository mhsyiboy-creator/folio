import {
  JALALI_MONTHS,
  gregorianIso,
  jMonthLength,
  parseGregorianIso,
  shiftJalaliMonth,
  todayJalaali,
} from "./jalali.ts";

export type Kind = "income" | "expense";
export type Role = "parent" | "member";
export type Generation = "parent" | "child";
export type Visibility = "parents" | "public" | "private";

export type Member = {
  id: string;
  title: string;
  role: Role;
  generation: Generation;
  isAdmin: boolean;
  linked: boolean;
  isMe: boolean;
};

export type ApprovalRequestType = "category_add" | "category_update" | "member_profile" | "allowance_request";
export type ApprovalStatus = "pending" | "approved" | "rejected";

export type ApprovalRequestPayload = {
  id?: string;
  kind?: Kind;
  label?: string;
  hashtag?: string;
  memberId?: string;
  title?: string;
  role?: Role;
  generation?: Generation;
  childId?: string;
  rials?: number;
  jy?: number;
  jm?: number;
  note?: string;
};

export type ApprovalRequest = {
  id: string;
  requesterMemberId: string;
  recipientMemberId?: string | null;
  requesterTitle: string;
  requestType: ApprovalRequestType;
  payload: ApprovalRequestPayload;
  status: ApprovalStatus;
  createdAt: string;
  reviewedAt: string | null;
};

export type ChecklistTask = {
  id: string;
  title: string;
  memberId: string;
  createdBy: string;
  jy: number;
  jm: number;
};

export type FeedbackNote = {
  id: string;
  senderTitle: string;
  householdName: string;
  message: string;
  createdAt: string;
};

export type Tx = {
  id: string;
  /** Legacy member association; expense ownership is explicit below. */
  memberId: string;
  /** Historical payer is unknown unless separately recorded. */
  payerMemberId: string | null;
  /** Expense beneficiary; null means the expense belongs to the household. */
  expenseOwnerMemberId: string | null;
  kind: Kind;
  rials: number;
  category: string;
  note: string;
  date: string;
};

export type TransactionScope = "all" | "public" | "me";

export function isPublicTransaction(tx: Tx) {
  return tx.kind === "expense" && tx.expenseOwnerMemberId == null;
}

export function isPersonalTransaction(tx: Tx) {
  return !isPublicTransaction(tx);
}

export function belongsToMember(tx: Tx, memberId: string) {
  if (!isPersonalTransaction(tx)) return false;
  return tx.kind === "expense" ? tx.expenseOwnerMemberId === memberId : tx.memberId === memberId;
}

export type RecurringFrequency = "weekly" | "monthly";
export type RecurringDecisionStatus = "confirmed" | "dismissed";

export type RecurringExpenseDecision = {
  signature: string;
  status: RecurringDecisionStatus;
  title: string;
  frequency: RecurringFrequency;
  expectedRials: number;
  category: string;
  ownerMemberId: string | null;
};

export type Installment = {
  id: string;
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

export type CustomCategory = {
  id: string;
  kind: Kind;
  label: string;
  hashtag: string;
};

export type Allowance = {
  id: string;
  childId: string;
  monthlyRials: number;
  note: string;
};

export type AllowancePayment = {
  id: string;
  allowanceId: string;
  childId: string;
  jy: number;
  jm: number;
  rials: number;
  note: string;
};

export type Board = {
  household: { id: string; name: string; inviteCode: string };
  me: { id: string; role: Role; title: string; generation: Generation; isAdmin: boolean };
  members: Member[];
  transactions: Tx[];
  recurringExpenseDecisions: RecurringExpenseDecision[];
  installments: Installment[];
  categories: CustomCategory[];
  allowances: Allowance[];
  allowancePayments: AllowancePayment[];
  checklistTasks: ChecklistTask[];
  goal: { name: string; targetRials: number };
  approvalRequests: ApprovalRequest[];
};

export const EXPENSE_CATEGORIES = [
  { id: "housing", label: "خانه", tag: "خانه" },
  { id: "food", label: "خوراک", tag: "خوراک" },
  { id: "transport", label: "رفت-وآمد", tag: "رفت-وآمد" },
  { id: "bills", label: "قبض", tag: "قبض" },
  { id: "health", label: "سلامت", tag: "سلامت" },
  { id: "shopping", label: "خرید", tag: "خرید" },
  { id: "leisure", label: "تفریح", tag: "تفریح" },
  { id: "pocket", label: "پول تو جیبی", tag: "پول-تو-جیبی" },
  { id: "other", label: "سایر", tag: "سایر" },
] as const;

export const INCOME_CATEGORIES = [
  { id: "salary", label: "حقوق", tag: "حقوق" },
  { id: "freelance", label: "پروژه", tag: "پروژه" },
  { id: "gift", label: "هدیه", tag: "هدیه" },
  { id: "other-in", label: "سایر", tag: "سایر-درآمد" },
] as const;

const ALL = [...EXPENSE_CATEGORIES, ...INCOME_CATEGORIES];

export const TITLE_SUGGESTIONS = ["پدر", "مادر", "همسر", "پسر", "دختر", "فرزند"] as const;

export function categoriesFor(kind: Kind, custom: CustomCategory[] = []) {
  const builtin = kind === "expense" ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  return [
    ...builtin.map((c) => ({ id: c.id, label: c.label, tag: c.tag })),
    ...custom.filter((c) => c.kind === kind).map((c) => ({ id: c.id, label: c.label, tag: c.hashtag })),
  ];
}

export function categoryLabel(id: string, custom: CustomCategory[] = []) {
  return custom.find((c) => c.id === id)?.label ?? ALL.find((c) => c.id === id)?.label ?? id;
}

export function categoryTag(id: string, custom: CustomCategory[] = []) {
  return custom.find((c) => c.id === id)?.hashtag ?? ALL.find((c) => c.id === id)?.tag ?? normalizeTag(id);
}

export function isParent(role: Role) {
  return role === "parent";
}

export function isChild(member: { generation: Generation }) {
  return member.generation === "child";
}

export function normalizeTag(raw: string) {
  const cleaned = raw.trim().replace(/^#+/u, "").replace(/\s+/g, "-");
  return cleaned.replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 32);
}

export function builtinTags() {
  return ALL.map((c) => c.tag);
}

export function canSeeInstallment(
  viewer: { id: string; generation: Generation },
  inst: { memberId: string; visibility: Visibility },
  members: { id: string; generation: Generation }[],
) {
  const owner = members.find((m) => m.id === inst.memberId);
  const ownerIsChild = owner?.generation === "child";
  if (!ownerIsChild || inst.visibility === "parents") return viewer.generation === "parent";
  if (inst.visibility === "private") return viewer.id === inst.memberId;
  return true;
}

export function canSeeAllowance(viewer: { id: string; generation: Generation }, childId: string) {
  return viewer.generation === "parent" || viewer.id === childId;
}

export function resolveVisibility(owner: Generation, requested: string | undefined): Visibility {
  if (owner !== "child") return "parents";
  return requested === "public" ? "public" : "private";
}

const faNumber = new Intl.NumberFormat("fa-IR");
const faPlain = new Intl.NumberFormat("fa-IR", { useGrouping: false });

export function formatNumber(rials: number) {
  return faNumber.format(Math.round(rials));
}

export function formatToman(amount: number) {
  return `${formatNumber(amount)} تومان`;
}

export function formatRial(rials: number) {
  return formatToman(rials);
}

export function formatPlain(n: number) {
  return faPlain.format(n);
}

export function parseRials(raw: string): number | null {
  const fa = "۰۱۲۳۴۵۶۷۸۹";
  const ar = "٠١٢٣٤٥٦٧٨٩";
  let s = raw.trim();
  s = s.replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)));
  s = s.replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)));
  s = s.replace(/[^\d]/g, "");
  if (!s) return null;
  const n = Number(s);
  if (!Number.isSafeInteger(n) || n <= 0) return null;
  return n;
}

export function monthLabel(jy: number, jm: number) {
  return `${JALALI_MONTHS[jm - 1]} ${formatPlain(jy)}`;
}

export function formatJalaliDay(iso: string) {
  const j = parseGregorianIso(iso);
  return `${formatPlain(j.jd)} ${JALALI_MONTHS[j.jm - 1]}`;
}

export function inJalaliMonth(iso: string, jy: number, jm: number) {
  const j = parseGregorianIso(iso);
  return j.jy === jy && j.jm === jm;
}

export function currentJalaliMonth(now = new Date()) {
  const j = todayJalaali(now);
  return { jy: j.jy, jm: j.jm, jd: j.jd };
}

export { gregorianIso, jMonthLength, parseGregorianIso, shiftJalaliMonth, JALALI_MONTHS };

export type SlotState = "before" | "after" | "paid" | "due" | "overdue" | "upcoming";

export function monthIndex(jy: number, jm: number) {
  return jy * 12 + (jm - 1);
}

export function installmentIndex(inst: Installment, jy: number, jm: number) {
  return monthIndex(jy, jm) - monthIndex(inst.startJy, inst.startJm);
}

export function slotState(inst: Installment, jy: number, jm: number, today = currentJalaliMonth()): SlotState {
  const idx = installmentIndex(inst, jy, jm);
  if (idx < 0) return "before";
  if (idx >= inst.totalCount) return "after";
  if (idx < inst.paidCount) return "paid";
  const view = monthIndex(jy, jm);
  const now = monthIndex(today.jy, today.jm);
  if (view < now) return "overdue";
  if (view === now && idx === inst.paidCount) return "due";
  return "upcoming";
}

export function slotLabel(state: SlotState) {
  switch (state) {
    case "paid":
      return "پرداخت شده";
    case "due":
      return "سررسید این ماه";
    case "overdue":
      return "معوق";
    case "upcoming":
      return "بعدی";
    default:
      return "خارج از برنامه";
  }
}

export function behindCount(inst: Installment, today = currentJalaliMonth()) {
  const idx = installmentIndex(inst, today.jy, today.jm);
  if (idx < 0) return 0;
  const dueSlots = Math.min(inst.totalCount, idx + 1);
  return Math.max(0, dueSlots - inst.paidCount);
}

export function dueInMonth(list: Installment[], jy: number, jm: number) {
  return list.reduce((sum, inst) => {
    const state = slotState(inst, jy, jm);
    return state === "due" || state === "overdue" ? sum + inst.monthlyRials : sum;
  }, 0);
}

export type CategoryTotal = {
  id: string;
  label: string;
  rials: number;
  share: number;
  count: number;
};

export function expenseTotals(txs: Tx[], custom: CustomCategory[] = []): CategoryTotal[] {
  const map = new Map<string, { rials: number; count: number }>();
  for (const tx of txs) {
    if (tx.kind !== "expense") continue;
    const row = map.get(tx.category) ?? { rials: 0, count: 0 };
    row.rials += tx.rials;
    row.count += 1;
    map.set(tx.category, row);
  }
  const total = [...map.values()].reduce((s, r) => s + r.rials, 0);
  return [...map.entries()]
    .map(([id, row]) => ({
      id,
      label: categoryLabel(id, custom),
      rials: row.rials,
      count: row.count,
      share: total ? row.rials / total : 0,
    }))
    .sort((a, b) => b.rials - a.rials);
}

export function sumKind(txs: Tx[], kind: Kind) {
  return txs.reduce((s, tx) => s + (tx.kind === kind ? tx.rials : 0), 0);
}

export type SearchType = "tx" | "installment" | "allowance" | "section";
export type SearchSort = "newest" | "oldest" | "amount-desc" | "amount-asc" | "alpha";

export type SearchDoc = {
  id: string;
  type: SearchType;
  title: string;
  detail: string;
  tags: string[];
  rials: number;
  stamp: number;
  memberId: string;
  anchor: string;
};

export function buildSearchDocs(board: Board): SearchDoc[] {
  const sections: SearchDoc[] = [
    {
      id: "section-pocket",
      type: "section",
      title: "پول تو جیبی",
      detail: "مبلغ ماهانه، واریز و خرج فرزندان",
      tags: ["پول-تو-جیبی"],
      rials: 0,
      stamp: 0,
      memberId: "",
      anchor: "tag-pocket",
    },
    {
      id: "section-inst",
      type: "section",
      title: "اقساط",
      detail: "قسط‌های قابل مشاهده",
      tags: ["اقساط"],
      rials: 0,
      stamp: 0,
      memberId: "",
      anchor: "tag-installments",
    },
    {
      id: "section-mine",
      type: "section",
      title: "قسط‌های من",
      detail: "قسط‌هایی که به نام شماست",
      tags: ["قسط-های-من"],
      rials: 0,
      stamp: 0,
      memberId: board.me.id,
      anchor: "tag-my-installments",
    },
    ...board.categories.map((category) => ({
      id: `cat-${category.id}`,
      type: "section" as const,
      title: category.label,
      detail: category.kind === "expense" ? "دسته هزینه" : "دسته درآمد",
      tags: [category.hashtag],
      rials: 0,
      stamp: 0,
      memberId: "",
      anchor: "tag-transactions",
    })),
  ];
  const txs = board.transactions.map((tx) => {
    const j = parseGregorianIso(tx.date);
    return {
      id: `tx-${tx.id}`,
      type: "tx" as const,
      title: categoryLabel(tx.category, board.categories),
      detail: `${tx.note} ${tx.kind === "expense" ? "هزینه" : "درآمد"}`.trim(),
      tags: [categoryTag(tx.category, board.categories)],
      rials: tx.rials,
      stamp: j.jy * 10000 + j.jm * 100 + j.jd,
      memberId: tx.memberId,
      anchor: "tag-transactions",
    };
  });
  const inst = board.installments.map((item) => ({
    id: `inst-${item.id}`,
    type: "installment" as const,
    title: item.title,
    detail: item.note,
    tags: ["اقساط", ...(item.memberId === board.me.id ? ["قسط-های-من"] : [])],
    rials: item.monthlyRials,
    stamp: item.startJy * 100 + item.startJm,
    memberId: item.memberId,
    anchor: item.memberId === board.me.id ? "tag-my-installments" : "tag-installments",
  }));
  const allowances = board.allowances.map((item) => ({
    id: `allow-${item.id}`,
    type: "allowance" as const,
    title: "پول تو جیبی",
    detail: item.note,
    tags: ["پول-تو-جیبی"],
    rials: item.monthlyRials,
    stamp: 0,
    memberId: item.childId,
    anchor: "tag-pocket",
  }));
  return [...sections, ...allowances, ...inst, ...txs];
}

export function searchDocs(
  docs: SearchDoc[],
  query: string,
  type: "all" | SearchType,
  memberId: string,
  sort: SearchSort,
) {
  const q = query.trim();
  const wantedTags = q
    .split(/\s+/)
    .filter((part) => part.startsWith("#"))
    .map((part) => normalizeTag(part).toLowerCase())
    .filter(Boolean);
  const text = q.replace(/#[^\s#]+/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
  const filtered = docs.filter((doc) => {
    if (type !== "all" && doc.type !== type) return false;
    if (memberId !== "all" && doc.memberId && doc.memberId !== memberId) return false;
    if (memberId !== "all" && !doc.memberId && doc.type !== "section") return false;
    if (wantedTags.length > 0) {
      const tags = doc.tags.map((tag) => tag.toLowerCase());
      if (!wantedTags.every((tag) => tags.some((item) => item === tag || item.includes(tag)))) return false;
    }
    if (!text) return true;
    const hay = `${doc.title} ${doc.detail} ${doc.tags.join(" ")}`.toLowerCase();
    return hay.includes(text);
  });
  const sections = filtered.filter((doc) => doc.type === "section");
  const rest = filtered.filter((doc) => doc.type !== "section");
  rest.sort((a, b) => {
    if (sort === "alpha") return a.title.localeCompare(b.title, "fa");
    if (sort === "amount-desc") return b.rials - a.rials;
    if (sort === "amount-asc") return a.rials - b.rials;
    if (sort === "oldest") return a.stamp - b.stamp;
    return b.stamp - a.stamp;
  });
  return [...sections, ...rest];
}
