import { useMemo, useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { ArrowDown, ArrowUp, Check, Pencil, X } from "lucide-react";
import { saveRecurringExpenseDecision } from "@/lib/budget/server";
import {
  buildMonthlyFinancialReport,
  compareMonthlyExpenses,
  detectRecurringExpenses,
  distributeMonthlyExpenses,
  topExpenseInsights,
  type RecurringCandidate,
} from "@/lib/budget/insights";
import {
  categoryLabel,
  currentJalaliMonth,
  formatJalaliDay,
  formatPlain,
  formatToman,
  parseRials,
  type Board,
  type RecurringFrequency,
} from "@/lib/budget/model";

type Month = { jy: number; jm: number };
type Run = (task: () => Promise<Board>, ok: string) => Promise<boolean>;

function Change({ value, percent }: { value: number; percent: number | null }) {
  if (value === 0) return <span className="text-xs text-faint">بدون تغییر</span>;
  const increase = value > 0;
  const Icon = increase ? ArrowUp : ArrowDown;
  return (
    <span className={`inline-flex items-center gap-1 text-xs ${increase ? "text-expense" : "text-income"}`}>
      <Icon className="h-3.5 w-3.5" />
      {percent == null ? "مبنای ماه قبل صفر" : `${formatPlain(Math.abs(Math.round(percent)))}٪`}
    </span>
  );
}

function RecurringCard({
  item,
  board,
  busy,
  run,
  canManage,
}: {
  item: RecurringCandidate;
  board: Board;
  busy: boolean;
  run: Run;
  canManage: boolean;
}) {
  const existing = item.decision;
  const [editing, setEditing] = useState(false);
  const [title, setTitle] = useState(existing?.title ?? item.title);
  const [amount, setAmount] = useState(String(existing?.expectedRials ?? item.estimatedRials));
  const [frequency, setFrequency] = useState<RecurringFrequency>(existing?.frequency ?? item.frequency);
  const [formError, setFormError] = useState("");
  const confirmed = existing?.status === "confirmed";
  const reducedMotion = useReducedMotion();

  async function save(status: "confirmed" | "dismissed") {
    const expectedRials = parseRials(amount);
    if (!expectedRials) {
      setFormError("مبلغ برآورد را درست وارد کنید");
      return;
    }
    if (title.trim().length < 2) {
      setFormError("عنوان را کوتاه و روشن بنویسید");
      return;
    }
    setFormError("");
    const saved = await run(
      () => saveRecurringExpenseDecision({
        data: {
          signature: item.signature,
          status,
          title: title.trim(),
          frequency,
          expectedRials,
        },
      }),
      status === "confirmed" ? "هزینهٔ تکرارشونده تأیید شد" : "این مورد رد شد",
    );
    if (saved) setEditing(false);
  }

  return (
    <li className="rounded-2xl border border-line/70 bg-bg/50 p-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="truncate font-medium">{existing?.title ?? item.title}</p>
            <span className={`rounded-full px-2 py-0.5 text-[10px] ${confirmed ? "bg-income/15 text-income" : existing?.status === "dismissed" ? "bg-raised text-faint" : "bg-accent/10 text-accent"}`}>
              {confirmed ? "تأییدشده" : existing?.status === "dismissed" ? "ردشده" : "نامزد تأیید"}
            </span>
          </div>
          <p className="mt-1 text-xs text-muted">
            {formatToman(existing?.expectedRials ?? item.estimatedRials)} · {categoryLabel(item.category, board.categories)} ·
            {" "}{(existing?.frequency ?? item.frequency) === "weekly" ? "هفتگی" : "ماهانه"} ·
            {" "}{item.ownerMemberId ? `خصوصیِ ${board.members.find((member) => member.id === item.ownerMemberId)?.title ?? "عضو"}` : "مشترک"} ·
            {" "}{formatPlain(item.occurrenceCount)} بار، آخرین ثبت {formatJalaliDay(item.lastOccurrence)}
          </p>
        </div>
        {canManage ? (
          <button type="button" className="press grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-line" aria-label="ویرایش هزینهٔ تکرارشونده" onClick={() => setEditing((value) => !value)}>
            <Pencil className="h-4 w-4" />
          </button>
        ) : null}
      </div>
      <AnimatePresence mode="wait" initial={false}>
      {editing && canManage ? (
        <m.div
          key="edit"
          initial={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
          animate={reducedMotion ? { opacity: 1 } : { opacity: 1, height: "auto", y: 0 }}
          exit={reducedMotion ? { opacity: 0 } : { opacity: 0, height: 0, y: -4 }}
          transition={{ duration: reducedMotion ? 0.12 : 0.22, ease: [0.22, 1, 0.36, 1] }}
          className="mt-3 space-y-2 overflow-hidden border-t border-line pt-3"
        >
          <label className="block text-xs text-muted">
            عنوان
            <input className="field mt-1" value={title} maxLength={80} onChange={(event) => setTitle(event.target.value)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="block text-xs text-muted">
              برآورد هر نوبت
              <input dir="ltr" inputMode="numeric" className="field mt-1 text-right tabular-nums" value={amount} onChange={(event) => setAmount(event.target.value)} />
            </label>
            <label className="block text-xs text-muted">
              تکرار
              <select className="field mt-1" value={frequency} onChange={(event) => setFrequency(event.target.value as RecurringFrequency)}>
                <option value="weekly">هفتگی</option>
                <option value="monthly">ماهانه</option>
              </select>
            </label>
          </div>
          {formError ? <p className="text-xs text-expense">{formError}</p> : null}
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} className="press flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg disabled:opacity-50" onClick={() => void save("confirmed")}>
              <Check className="h-3.5 w-3.5" /> تأیید و ذخیره
            </button>
            <button type="button" disabled={busy} className="press flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-xs disabled:opacity-50" onClick={() => void save("dismissed")}>
              <X className="h-3.5 w-3.5" /> رد کردن
            </button>
          </div>
        </m.div>
      ) : canManage ? (
        <m.div
          key="actions"
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -4 }}
          transition={{ duration: 0.18 }}
          className="mt-2 flex flex-wrap gap-2"
        >
          {!confirmed ? (
            <button type="button" disabled={busy} className="press h-9 rounded-lg bg-accent px-3 text-xs font-medium text-accent-fg disabled:opacity-50" onClick={() => void save("confirmed")}>
              تأیید
            </button>
          ) : (
            <button type="button" disabled={busy} className="press h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50" onClick={() => void save("dismissed")}>
              لغو تأیید
            </button>
          )}
          {existing?.status !== "dismissed" ? (
            <button type="button" disabled={busy} className="press h-9 rounded-lg border border-line px-3 text-xs text-muted disabled:opacity-50" onClick={() => void save("dismissed")}>
              رد
            </button>
          ) : (
            <button type="button" disabled={busy} className="press h-9 rounded-lg border border-line px-3 text-xs disabled:opacity-50" onClick={() => void save("confirmed")}>
              تأیید دوباره
            </button>
          )}
        </m.div>
      ) : null}
      </AnimatePresence>
    </li>
  );
}

export function ExpenseInsights({
  board,
  month,
  busy,
  run,
}: {
  board: Board;
  month: Month;
  busy: boolean;
  run: Run;
}) {
  const comparison = useMemo(
    () => compareMonthlyExpenses(board.transactions, board.categories, month.jy, month.jm),
    [board.transactions, board.categories, month],
  );
  const distribution = useMemo(
    () => distributeMonthlyExpenses(board.transactions, board.members, month.jy, month.jm),
    [board.transactions, board.members, month],
  );
  const recurring = useMemo(
    () => detectRecurringExpenses(board.transactions, board.recurringExpenseDecisions),
    [board.transactions, board.recurringExpenseDecisions],
  );
  const canManageRecurring = board.me.role === "parent" || board.me.isAdmin;
  const report = useMemo(
    () => buildMonthlyFinancialReport(comparison, recurring, distribution.privateExpenses, distribution.sharedRials),
    [comparison, recurring, distribution],
  );
  const currentMonth = currentJalaliMonth();
  const top = useMemo(
    () => topExpenseInsights(
      board.transactions,
      board.categories,
      board.recurringExpenseDecisions,
      currentMonth.jy,
      currentMonth.jm,
    ),
    [board.transactions, board.categories, board.recurringExpenseDecisions, currentMonth.jy, currentMonth.jm],
  );
  const increases = comparison.categories.filter((item) => item.changeRials > 0).sort((a, b) => b.changeRials - a.changeRials).slice(0, 2);
  const decreases = comparison.categories.filter((item) => item.changeRials < 0).sort((a, b) => a.changeRials - b.changeRials).slice(0, 2);

  return (
    <>
      <section className="mt-3 rounded-card border border-line bg-surface p-4 shadow-panel sm:p-5">
        <div>
          <p className="text-xs text-faint">بینش‌های این ماه</p>
          <h2 className="mt-1 font-display text-lg font-semibold">سه هزینهٔ مهم · ماه جاری</h2>
        </div>
        {top.length ? (
          <ol className="mt-3 space-y-2">
            {top.map((item, index) => (
              <li key={item.key} className="flex items-center justify-between gap-3 rounded-xl border border-line/70 bg-bg/50 p-3">
                <span className="flex min-w-0 items-center gap-3">
                  <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-raised text-xs tabular-nums">{formatPlain(index + 1)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{item.title}</span>
                    <span className="block truncate text-xs text-faint">{item.detail}{item.changeRials != null && item.changeRials !== 0 ? ` · ${item.changeRials > 0 ? "افزایش" : "کاهش"} ${formatToman(Math.abs(item.changeRials))}` : ""}</span>
                  </span>
                </span>
                <span className="shrink-0 text-sm font-semibold tabular-nums">{formatToman(item.amount)}</span>
              </li>
            ))}
          </ol>
        ) : (
          <p className="mt-3 text-sm text-muted">برای ماه جاری هزینهٔ ثبت‌شده‌ای برای رتبه‌بندی نیست.</p>
        )}
      </section>

      <section className="mt-3 rounded-card border border-line bg-surface p-4 shadow-panel sm:p-5">
        <p className="text-xs text-faint">مقایسهٔ ماهانه</p>
        <h2 className="mt-1 font-display text-lg font-semibold">هزینه‌های {month.jy}/{formatPlain(month.jm)} در برابر ماه قبل</h2>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <div className="rounded-xl border border-line/70 bg-bg/50 p-3">
            <p className="text-xs text-muted">این ماه</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">{formatToman(comparison.currentRials)}</p>
          </div>
          <div className="rounded-xl border border-line/70 bg-bg/50 p-3">
            <p className="text-xs text-muted">ماه قبل</p>
            <p className="mt-1 text-sm font-semibold tabular-nums">{comparison.previousAvailable ? formatToman(comparison.previousRials) : "داده‌ای ثبت نشده"}</p>
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-raised/60 p-3">
          {comparison.previousAvailable ? (
            <>
              <span className="text-sm text-muted">
                {comparison.changeRials > 0 ? "افزایش" : comparison.changeRials < 0 ? "کاهش" : "تغییر"}:
                {" "}{formatToman(Math.abs(comparison.changeRials))}
              </span>
              <Change value={comparison.changeRials} percent={comparison.changePercent} />
            </>
          ) : (
            <span className="text-sm text-muted">مبنای مقایسه در دسترس نیست</span>
          )}
        </div>
        {comparison.categories.length ? (
          <ul className="mt-3 divide-y divide-line/70">
            {comparison.categories.map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0">
                  <span className="block truncate">{item.label}</span>
                  <span className="text-[11px] text-faint">ماه قبل: {comparison.previousAvailable ? formatToman(item.previousRials) : "—"}</span>
                </span>
                <span className="shrink-0 text-left">
                  <span className="block tabular-nums">{formatToman(item.currentRials)}</span>
                  {comparison.previousAvailable ? <Change value={item.changeRials} percent={item.changePercent} /> : null}
                </span>
              </li>
            ))}
          </ul>
        ) : <p className="mt-3 text-sm text-muted">در این دو ماه هزینه‌ای ثبت نشده است.</p>}
        {increases.length || decreases.length ? (
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {increases.length ? <div className="rounded-xl border border-expense/20 bg-expense/5 p-3 text-xs leading-6"><strong className="text-expense">بیشترین افزایش‌ها</strong><p>{increases.map((item) => `${item.label}: ${formatToman(item.changeRials)}`).join(" · ")}</p></div> : null}
            {decreases.length ? <div className="rounded-xl border border-income/20 bg-income/5 p-3 text-xs leading-6"><strong className="text-income">بیشترین کاهش‌ها</strong><p>{decreases.map((item) => `${item.label}: ${formatToman(Math.abs(item.changeRials))}`).join(" · ")}</p></div> : null}
          </div>
        ) : null}
      </section>

      <section className="mt-3 rounded-card border border-line bg-surface p-4 shadow-panel sm:p-5">
        <p className="text-xs text-faint">انتساب هزینه</p>
        <h2 className="mt-1 font-display text-lg font-semibold">خصوصی و مشترک</h2>
        {distribution.privateExpenses.length ? (
          <>
            <p className="mt-3 text-xs text-muted">هزینه‌های خصوصی · مجموع {formatToman(distribution.privateRials)}</p>
            <ul className="mt-2 space-y-2">
              {distribution.privateExpenses.map((item) => (
                <li key={item.memberId} className="flex items-center justify-between gap-3 text-sm">
                  <span className="truncate">{item.title}</span>
                  <span className="shrink-0 text-left tabular-nums">{formatToman(item.rials)} <span className="text-xs text-faint">({formatPlain(Math.round(item.share * 100))}٪)</span></span>
                </li>
              ))}
            </ul>
          </>
        ) : <p className="mt-3 text-sm text-muted">هزینهٔ خصوصی ثبت نشده است.</p>}
        <div className="mt-3 flex items-center justify-between gap-3 border-t border-line pt-3 text-sm">
          <span>هزینهٔ مشترک خانواده</span>
          <span className="font-medium tabular-nums">{formatToman(distribution.sharedRials)}</span>
        </div>
        <p className="mt-2 text-[11px] leading-5 text-faint">هزینهٔ مشترک به‌طور مساوی یا دلخواه بین اعضا تقسیم نشده است.</p>
      </section>

      <section className="mt-3 rounded-card border border-line bg-surface p-4 shadow-panel sm:p-5">
        <p className="text-xs text-faint">گزارش قاعده‌محور</p>
        <h2 className="mt-1 font-display text-lg font-semibold">خلاصهٔ مالی {month.jy}/{formatPlain(month.jm)}</h2>
        <p className="mt-3 text-sm leading-7 text-muted">{report}</p>
      </section>

      <section className="mt-3 rounded-card border border-line bg-surface p-4 shadow-panel sm:p-5">
        <div>
          <p className="text-xs text-faint">بر پایهٔ شرح، دسته، مبلغ و فاصلهٔ ثبت‌ها</p>
          <h2 className="mt-1 font-display text-lg font-semibold">هزینه‌های تکرارشونده</h2>
        </div>
        <p className="mt-2 text-xs leading-5 text-faint">این‌ها فقط پیشنهاد هستند تا وقتی سرپرست تأییدشان کند؛ هیچ تراکنش یا تعهدی خودکار ساخته نمی‌شود.</p>
        {recurring.length ? (
          <ul className="mt-3 space-y-2">
            {recurring.map((item) => (
              <RecurringCard key={item.signature} item={item} board={board} busy={busy} run={run} canManage={canManageRecurring} />
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-muted">برای تشخیص هفتگی یا ماهانه، هنوز سه ثبت هم‌شرح و با مبلغ نزدیک در دسترس نیست.</p>
        )}
      </section>
    </>
  );
}
