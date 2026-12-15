import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import {
  ArrowDownLeft,
  ArrowUpRight,
  BellRing,
  CalendarClock,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Plus,
  Target,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { CategoryIcon } from "@/components/folio/icons";
import { MotionDetails } from "@/components/ui/motion-details";
import { AnimatedNumber } from "@/components/folio/animated-number";
import { BetaBadge } from "@/components/folio/beta-badge";
import { ComingSoonTeaser } from "@/components/folio/coming-soon-teaser";
import { FatherChecklist } from "@/components/folio/father-checklist";
import { chartFill } from "@/components/folio/chart-colors";
import { FeedbackWidget } from "@/components/folio/feedback-widget";
import { ExpenseInsights } from "@/components/folio/expense-insights";
import { NotificationsBell } from "@/components/folio/notifications-bell";
import { TehranClock } from "@/components/folio/tehran-clock";
import { PocketSection } from "@/components/folio/pocket";
import { SearchPanel } from "@/components/folio/search-panel";
import { SpendPie } from "@/components/folio/spend-pie";
import {
  buildSmartNotifications,
  loadActivityNotifications,
  notifyUserAction,
  pushActivityNotification,
  type AppNotification,
} from "@/lib/notifications";
import { authEnabled, signOut } from "@/lib/auth/client";
import { hasGateSessionMarker } from "@/lib/auth/gate-session-marker";
import { useCurrentUser } from "@/lib/auth/use-current-user";
import {
  countNewRealtimeActivity,
  createRealtimeSnapshot,
  type RealtimeSnapshot,
} from "@/lib/realtime-activity";
import {
  addInstallment,
  addTransaction,
  deleteInstallment,
  deleteTransaction,
  loadBoard,
  payInstallment,
  updateInstallment,
  updateTransaction,
} from "@/lib/budget/server";
import {
  JALALI_MONTHS,
  behindCount,
  belongsToMember,
  categoriesFor,
  categoryLabel,
  categoryTag,
  currentJalaliMonth,
  dueInMonth,
  expenseTotals,
  formatJalaliDay,
  formatNumber,
  formatPlain,
  formatToman,
  gregorianIso,
  inJalaliMonth,
  isParent,
  isPublicTransaction,
  jMonthLength,
  monthLabel,
  parseGregorianIso,
  parseRials,
  shiftJalaliMonth,
  slotLabel,
  slotState,
  sumKind,
  type Board,
  type Installment,
  type Kind,
  type Tx,
} from "@/lib/budget/model";

function messageOf(err: unknown) {
  return err instanceof Error && err.message ? err.message : "کاری انجام نشد. دوباره تلاش کنید.";
}

function Fold({
  title,
  hint,
  children,
  open = false,
  id,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
  open?: boolean;
  id?: string;
}) {
  return (
    <MotionDetails
      id={id}
      defaultOpen={open}
      className="fold mt-3 rounded-card border border-line bg-surface shadow-panel"
      summaryClassName="flex cursor-pointer items-center justify-between gap-3 px-4 py-3.5"
      summary={
        <>
          <span className="min-w-0">
            <span className="block font-medium">{title}</span>
            {hint ? <span className="mt-0.5 block truncate text-xs text-faint">{hint}</span> : null}
          </span>
          <ChevronDown className="fold-chev h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
        </>
      }
    >
      <div className="border-t border-line px-4 py-4">{children}</div>
    </MotionDetails>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm text-muted">{label}</span>
      {children}
    </label>
  );
}

function AmountInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const parsed = parseRials(value);
  return (
    <Field label="مبلغ به تومان">
      <input
        dir="ltr"
        inputMode="numeric"
        className="field text-right tabular-nums"
        value={value}
        placeholder="۰"
        onChange={(e) => onChange(e.target.value)}
      />
      {parsed ? <span className="mt-1 block text-xs text-faint tabular-nums">{formatToman(parsed)}</span> : null}
    </Field>
  );
}

function JalaliPicker({
  value,
  onChange,
}: {
  value: { jy: number; jm: number; jd: number };
  onChange: (next: { jy: number; jm: number; jd: number }) => void;
}) {
  const today = currentJalaliMonth();
  const years = [];
  for (let y = today.jy - 3; y <= today.jy + 2; y += 1) years.push(y);
  const len = jMonthLength(value.jy, value.jm);
  return (
    <div className="grid grid-cols-3 gap-2">
      <Field label="روز">
        <select
          className="field"
          value={Math.min(value.jd, len)}
          onChange={(e) => onChange({ ...value, jd: Number(e.target.value) })}
        >
          {Array.from({ length: len }, (_, i) => i + 1).map((d) => (
            <option key={d} value={d}>
              {formatPlain(d)}
            </option>
          ))}
        </select>
      </Field>
      <Field label="ماه">
        <select
          className="field"
          value={value.jm}
          onChange={(e) => onChange({ ...value, jm: Number(e.target.value) })}
        >
          {JALALI_MONTHS.map((name, i) => (
            <option key={name} value={i + 1}>
              {name}
            </option>
          ))}
        </select>
      </Field>
      <Field label="سال">
        <select
          className="field"
          value={value.jy}
          onChange={(e) => onChange({ ...value, jy: Number(e.target.value) })}
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {formatPlain(y)}
            </option>
          ))}
        </select>
      </Field>
    </div>
  );
}

function memberTitle(board: Board, id: string) {
  return board.members.find((m) => m.id === id)?.title ?? "عضو";
}

type RealtimeNotice = {
  mode: "live" | "summary";
  messageCount: number;
  taskCount: number;
};

function activityForBoard(board: Board) {
  const messages = board.approvalRequests
    .filter(
      (request) =>
        request.requesterMemberId !== board.me.id || request.status !== "pending",
    )
    .map((request) =>
      request.requesterMemberId === board.me.id
        ? `reply:${request.id}:${request.status}`
        : `request:${request.id}`,
    );
  const tasks =
    board.me.isAdmin || isParent(board.me.role)
      ? board.approvalRequests
          .filter(
            (request) =>
              request.status === "pending" &&
              (board.me.isAdmin || request.requestType === "allowance_request"),
          )
          .map((request) => `approval:${request.id}`)
      : [];
  return { messages, tasks };
}

function loadRealtimeSnapshot(userId: string): RealtimeSnapshot | null {
  try {
    const raw = window.localStorage.getItem(`folio.realtime-activity.v1.${userId}`);
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const snapshot = value as Partial<RealtimeSnapshot>;
    if (
      typeof snapshot.lastSeenAt !== "number" ||
      !Array.isArray(snapshot.messages) ||
      !snapshot.messages.every((id) => typeof id === "string") ||
      !Array.isArray(snapshot.tasks) ||
      !snapshot.tasks.every((id) => typeof id === "string")
    ) {
      return null;
    }
    return {
      lastSeenAt: snapshot.lastSeenAt,
      messages: snapshot.messages,
      tasks: snapshot.tasks,
    };
  } catch {
    return null;
  }
}

function playRealtimeNotificationSound() {
  if (typeof window === "undefined" || !("AudioContext" in window)) return;
  try {
    const context = new window.AudioContext();
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.setValueAtTime(740, context.currentTime);
    oscillator.frequency.exponentialRampToValueAtTime(920, context.currentTime + 0.11);
    gain.gain.setValueAtTime(0.0001, context.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.035, context.currentTime + 0.025);
    gain.gain.exponentialRampToValueAtTime(0.0001, context.currentTime + 0.2);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.onended = () => void context.close();
    oscillator.start();
    oscillator.stop(context.currentTime + 0.21);
  } catch {
    // Audio is optional and may be unavailable until the user interacts with the page.
  }
}

function RealtimeActivityBanner({
  notice,
  onDismiss,
  onView,
}: {
  notice: RealtimeNotice;
  onDismiss: () => void;
  onView: () => void;
}) {
  const summary = notice.mode === "summary";
  const liveTitle =
    notice.messageCount > 0 && notice.taskCount > 0
      ? "پیام و تسک جدید"
      : notice.messageCount > 0
        ? "پیام جدید"
        : "تسک جدید";
  return (
    <aside
      role="status"
      aria-live="polite"
      className="realtime-banner"
    >
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-income/15 text-income">
        <BellRing className="h-5 w-5" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">
          {summary ? "به فولیو خوش برگشتید" : liveTitle}
        </p>
        <p className="mt-0.5 text-xs leading-5 text-muted">
          شما {formatPlain(notice.messageCount)} پیام جدید و {formatPlain(notice.taskCount)} تسک جدید دارید
        </p>
      </div>
      {summary ? (
        <button
          type="button"
          onClick={onView}
          className="press h-9 shrink-0 rounded-xl bg-accent px-3 text-xs font-medium text-accent-fg"
        >
          مشاهده
        </button>
      ) : null}
      <button
        type="button"
        onClick={onDismiss}
        aria-label="بستن اعلان"
        className="press absolute right-2 top-2 grid h-9 w-9 place-items-center rounded-xl border border-expense/40 bg-expense/15 text-expense hover:bg-expense/25"
      >
        <X className="h-4 w-4" />
      </button>
    </aside>
  );
}

export function HouseholdApp({
  userId,
  canVote,
}: {
  userId: string;
  canVote: boolean;
}) {
  const navigate = useNavigate();
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState("");
  const [pollError, setPollError] = useState("");
  const [flash, setFlash] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const mutationVersion = useRef(0);
  const today = currentJalaliMonth();
  const [month, setMonth] = useState({ jy: today.jy, jm: today.jm });
  const [filter, setFilter] = useState<string>("all");
  const [realtimeNotice, setRealtimeNotice] = useState<RealtimeNotice | null>(null);
  const [activityNotifications, setActivityNotifications] = useState<AppNotification[]>(() => loadActivityNotifications());

  useEffect(() => {
    let live = true;
    let inFlight = false;
    let firstLoad = true;
    let returnedFromAway = false;
    let previous = loadRealtimeSnapshot(userId);

    setBoard(null);
    setError("");
    setPollError("");
    setRealtimeNotice(null);

    async function refreshBoard() {
      if (!live || document.hidden || inFlight || busyRef.current) return;
      inFlight = true;
      const requestVersion = mutationVersion.current;
      try {
        const next = await loadBoard();
        if (!live || busyRef.current || requestVersion !== mutationVersion.current) return;

        const activity = activityForBoard(next);
        const counts = countNewRealtimeActivity(previous, activity);
        const mode = firstLoad || returnedFromAway ? "summary" : "live";
        if (counts.messageCount > 0 || counts.taskCount > 0) {
          setRealtimeNotice({ mode, ...counts });
          if (mode === "live") playRealtimeNotificationSound();
        }

        previous = createRealtimeSnapshot(activity);
        try {
          window.localStorage.setItem(
            `folio.realtime-activity.v1.${userId}`,
            JSON.stringify(previous),
          );
        } catch {
          // Keep the live session working when browser storage is unavailable.
        }
        setBoard(next);
        setPollError("");
        firstLoad = false;
        returnedFromAway = false;
      } catch (err) {
        if (live) {
          if (firstLoad) setError(messageOf(err));
          else setPollError(messageOf(err));
        }
      } finally {
        inFlight = false;
      }
    }

    function handleVisibilityChange() {
      if (document.hidden) {
        returnedFromAway = true;
        return;
      }
      void refreshBoard();
    }

    void refreshBoard();
    const timer = window.setInterval(() => {
      if (!document.hidden) void refreshBoard();
    }, 2000);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      live = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [userId]);

  useEffect(() => {
    if (!realtimeNotice) return;
    const timer = window.setTimeout(() => setRealtimeNotice(null), 5000);
    return () => window.clearTimeout(timer);
  }, [realtimeNotice]);

  useEffect(() => {
    if (!board || typeof window === "undefined") return;
    const key = `folio.approval-sync.v1.${userId}`;
    let previous: Record<string, string> = {};
    let initialized = false;
    try {
      const raw = window.localStorage.getItem(key);
      if (raw) {
        const parsed: unknown = JSON.parse(raw);
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          previous = Object.fromEntries(
            Object.entries(parsed).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
          );
          initialized = true;
        }
      }
    } catch {
      previous = {};
    }

    const next: Record<string, string> = {};
    function publish(title: string, body: string, level: "success" | "info" | "warning") {
      notifyUserAction(title, body, level);
      setActivityNotifications(pushActivityNotification(title, body, level));
    }

    for (const request of board.approvalRequests) {
      const oldStatus = previous[request.id];
      if (oldStatus === "pending" && request.status !== "pending" && request.requesterMemberId === board.me.id) {
        if (request.requestType === "member_profile") {
          const approved = request.status === "approved";
          publish(
            approved ? "درخواست تغییر نام شما تایید شد" : "درخواست تغییر نام شما رد شد",
            approved
              ? `نام شما به «${request.payload.title ?? ""}» تغییر کرد.`
              : `درخواست تغییر نام به «${request.payload.title ?? ""}» تایید نشد.`,
            approved ? "success" : "warning",
          );
        } else if (request.requestType === "allowance_request") {
          if (request.status === "rejected") {
            const monthName = JALALI_MONTHS[(request.payload.jm ?? 1) - 1] ?? "";
            publish(
              "درخواست پول توجیبی رد شد",
              `${formatToman(request.payload.rials ?? 0)} برای ${monthName} تایید نشد.`,
              "warning",
            );
          }
        }
      } else if (initialized && !oldStatus && request.status === "pending") {
        if (
          request.requestType === "member_profile" &&
          board.me.isAdmin &&
          request.requesterMemberId !== board.me.id
        ) {
          publish(
            "درخواست تغییر نام و نقش جدید",
            `${request.requesterTitle} درخواست تغییر نام به «${request.payload.title ?? ""}» داده است.`,
            "info",
          );
        } else if (
          request.requestType === "allowance_request" &&
          request.requesterMemberId !== board.me.id &&
          (board.me.isAdmin ||
            board.me.role === "parent" ||
            board.me.generation === "parent" ||
            request.recipientMemberId === board.me.id)
        ) {
          publish(
            `درخواست پول توجیبی از ${request.requesterTitle}`,
            `${formatToman(request.payload.rials ?? 0)} برای ${JALALI_MONTHS[(request.payload.jm ?? 1) - 1] ?? ""}`,
            "info",
          );
        }
      }
      next[request.id] = request.status;
    }

    try {
      window.localStorage.setItem(key, JSON.stringify(Object.fromEntries(Object.entries(next).slice(-100))));
    } catch {
      // The board poll remains functional if browser storage is unavailable.
    }
  }, [board, userId]);

  useEffect(() => {
    if (!board || typeof window === "undefined") return;
    const seenKey = "folio.seen.approved.allowances.v1";
    let seen: string[] = [];
    try {
      const raw = window.localStorage.getItem(seenKey);
      if (raw) seen = JSON.parse(raw) as string[];
    } catch {
      seen = [];
    }
    const newlyApproved = board.approvalRequests.filter(
      (request) =>
        request.requestType === "allowance_request" &&
        request.requesterMemberId === board.me.id &&
        request.status === "approved" &&
        !seen.includes(request.id),
    );
    if (newlyApproved.length > 0) {
      for (const request of newlyApproved) {
        const body = `${formatToman(request.payload.rials ?? 0)} برای ${JALALI_MONTHS[(request.payload.jm ?? 1) - 1] ?? ""}`;
        notifyUserAction("پول توجیبی شما تایید و واریز شد", body);
        setActivityNotifications(pushActivityNotification("پول توجیبی شما تایید و واریز شد", body));
        seen.push(request.id);
      }
      try {
        window.localStorage.setItem(seenKey, JSON.stringify(seen.slice(-50)));
      } catch {
        /* ignore */
      }
    }
  }, [board]);

  async function run(task: () => Promise<Board>, ok: string) {
    mutationVersion.current += 1;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      setBoard(await task());
      setFlash(ok);
      notifyUserAction(ok, monthLabel(month.jy, month.jm));
      setActivityNotifications(pushActivityNotification(ok, monthLabel(month.jy, month.jm)));
      return true;
    } catch (err) {
      const msg = messageOf(err);
      setError(msg);
      notifyUserAction("عملیات انجام نشد", msg, "warning");
      return false;
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  function viewRealtimeNotice() {
    const hasTasks = Boolean(realtimeNotice?.taskCount);
    setRealtimeNotice(null);
    if (hasTasks) {
      const checklist = document.getElementById("tag-monthly-checklist");
      if (checklist) {
        if (checklist instanceof HTMLDetailsElement) checklist.open = true;
        checklist.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
    }
    void navigate({ to: "/panel" });
  }

  async function retryLoadBoard() {
    setError("");
    try {
      setBoard(await loadBoard());
    } catch (err) {
      setError(messageOf(err));
    }
  }

  if (!board && !error) {
    return (
      <div className="space-y-3 py-6">
        <div className="h-36 animate-pulse rounded-card bg-surface" />
        <div className="h-16 animate-pulse rounded-card bg-surface" />
        <div className="h-40 animate-pulse rounded-card bg-surface" />
      </div>
    );
  }

  if (!board) {
    return (
      <div className="py-16 text-center">
        <p className="text-muted">{error}</p>
        <button
          type="button"
          className="press mt-4 h-11 rounded-md bg-accent px-4 text-sm font-medium text-accent-fg"
          onClick={() => void retryLoadBoard()}
        >
          تلاش دوباره
        </button>
      </div>
    );
  }

  return (
    <div className="pb-10">
      <FeedbackWidget />
      {realtimeNotice ? (
        <RealtimeActivityBanner
          notice={realtimeNotice}
          onDismiss={() => setRealtimeNotice(null)}
          onView={viewRealtimeNotice}
        />
      ) : null}
      <Ledger
        board={board}
        month={month}
        setMonth={setMonth}
        filter={filter}
        setFilter={setFilter}
        busy={busy}
        error={error || pollError}
        flash={flash}
        run={run}
        canVote={canVote}
        activityNotifications={activityNotifications}
        onClearActivity={() => setActivityNotifications([])}
      />
    </div>
  );
}

function Ledger({
  board,
  month,
  setMonth,
  filter,
  setFilter,
  busy,
  error,
  flash,
  run,
  canVote,
  activityNotifications,
  onClearActivity,
}: {
  board: Board;
  month: { jy: number; jm: number };
  setMonth: (next: { jy: number; jm: number }) => void;
  filter: string;
  setFilter: (id: string) => void;
  busy: boolean;
  error: string;
  flash: string;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
  canVote: boolean;
  activityNotifications: AppNotification[];
  onClearActivity: () => void;
}) {
  const [summaryTab, setSummaryTab] = useState<"family" | "personal">("family");
  const monthTx = useMemo(
    () => board.transactions.filter((tx) => inJalaliMonth(tx.date, month.jy, month.jm)),
    [board.transactions, month],
  );
  const visible = filter === "all"
    ? monthTx
    : filter === "public"
      ? monthTx.filter(isPublicTransaction)
      : filter === "me"
        ? monthTx.filter((tx) => belongsToMember(tx, board.me.id))
        : monthTx.filter((tx) => tx.memberId === filter);
  const visiblePublicInstallments = filter === "all" || filter === "public"
    ? board.installments.filter((item) => item.visibility === "public")
    : [];
  const income = sumKind(monthTx, "income");
  const expense = sumKind(monthTx, "expense");
  const remaining = income - expense;
  const dues = dueInMonth(board.installments, month.jy, month.jm);
  const after = remaining - dues;
  const spendRatio = income > 0 ? Math.min(100, Math.round((expense / income) * 100)) : expense > 0 ? 100 : 0;

  // Personal finance ("مدیریت مالی من")
  const myMonthTx = useMemo(() => monthTx.filter((tx) => belongsToMember(tx, board.me.id)), [monthTx, board.me.id]);
  const myIncome = sumKind(myMonthTx, "income");
  const myExpense = sumKind(myMonthTx, "expense");
  const myRemaining = myIncome - myExpense;
  const myInstallments = useMemo(
    () => board.installments.filter((item) => item.memberId === board.me.id),
    [board.installments, board.me.id],
  );
  const myDues = dueInMonth(myInstallments, month.jy, month.jm);
  const myAfter = myRemaining - myDues;
  const myTopCategories = useMemo(
    () =>
      expenseTotals(
        myMonthTx.filter((tx) => tx.kind === "expense"),
        board.categories,
      ).slice(0, 3),
    [myMonthTx, board.categories],
  );
  const myAllowance = useMemo(
    () => board.allowances.find((a) => a.childId === board.me.id) ?? null,
    [board.allowances, board.me.id],
  );
  const myAllowancePaid = useMemo(
    () =>
      myAllowance
        ? board.allowancePayments.some(
            (p) => p.allowanceId === myAllowance.id && p.jy === month.jy && p.jm === month.jm,
          )
        : false,
    [myAllowance, board.allowancePayments, month],
  );

  const smartNotifications = useMemo(() => buildSmartNotifications(board), [board]);

  const totals = expenseTotals(
    visible.filter((tx) => tx.kind === "expense"),
    board.categories,
  );
  const expenseVisible = sumKind(visible, "expense");
  const today = currentJalaliMonth();
  const isNow = month.jy === today.jy && month.jm === today.jm;
  const goalPct = board.goal.targetRials > 0 ? Math.max(0, Math.min(1, remaining / board.goal.targetRials)) : 0;

  function jumpToSection(id: string) {
    const el = document.getElementById(id);
    if (el) {
      if (el instanceof HTMLDetailsElement) el.open = true;
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <>
      <div className="sticky top-0 z-20 -mx-4 border-b border-line bg-bg/90 px-4 py-3 backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              <p className="text-xs text-faint">فولیو</p>
              <BetaBadge />
            </div>
            <h1 className="truncate font-display text-xl font-semibold">{board.household.name}</h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <NotificationsBell
              smartNotifications={smartNotifications}
              activityNotifications={activityNotifications}
              onClearActivity={onClearActivity}
            />
            <Identity />
            <Link to="/panel" className="press h-10 shrink-0 rounded-md border border-line px-3 text-sm leading-10">
              پنل
            </Link>
          </div>
        </div>
        <div className="text-center">
          <TehranClock />
        </div>
        <div className="mt-2 flex items-center justify-between gap-2">
          <button
            type="button"
            className="press grid h-11 w-11 place-items-center rounded-md border border-line"
            aria-label="ماه قبل"
            onClick={() => setMonth(shiftJalaliMonth(month.jy, month.jm, -1))}
          >
            <ChevronRight className="h-5 w-5" />
          </button>
          <div className="text-center">
            <p className="font-medium">{monthLabel(month.jy, month.jm)}</p>
            {isNow ? (
              <p className="text-xs text-faint">ماه جاری</p>
            ) : (
              <button
                type="button"
                className="text-xs text-muted underline-offset-4 hover:underline"
                onClick={() => setMonth({ jy: today.jy, jm: today.jm })}
              >
                برگشت به ماه جاری
              </button>
            )}
          </div>
          <button
            type="button"
            className="press grid h-11 w-11 place-items-center rounded-md border border-line"
            aria-label="ماه بعد"
            onClick={() => setMonth(shiftJalaliMonth(month.jy, month.jm, 1))}
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
        </div>
      </div>

      {(error || flash) && (
        <p className={`mt-3 text-sm ${error ? "text-expense" : "text-income"}`}>{error || flash}</p>
      )}

      <m.section
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="relative mt-4 overflow-hidden rounded-card border border-line bg-gradient-to-br from-surface via-surface to-raised/85 p-5 shadow-panel sm:p-6"
      >
        <div
          className="pointer-events-none absolute -top-20 -left-20 h-44 w-44 rounded-full bg-income/10 blur-3xl"
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute -bottom-24 -right-16 h-44 w-44 rounded-full bg-accent/5 blur-3xl"
          aria-hidden="true"
        />

        {/* Segmented Control inside the hero card */}
        <div
          role="tablist"
          aria-label="نمای خلاصه مالی"
          className="relative grid grid-cols-2 gap-1 rounded-2xl border border-line/80 bg-bg/75 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={summaryTab === "family"}
            onClick={() => setSummaryTab("family")}
            className={`press flex h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium sm:text-sm ${
              summaryTab === "family"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-muted hover:text-fg"
            }`}
          >
            <Users className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">مانده خانواده در این ماه</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={summaryTab === "personal"}
            onClick={() => setSummaryTab("personal")}
            className={`press flex h-10 items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-medium sm:text-sm ${
              summaryTab === "personal"
                ? "bg-accent text-accent-fg shadow-sm"
                : "text-muted hover:text-fg"
            }`}
          >
            <Wallet className="h-3.5 w-3.5 shrink-0" />
            <span className="truncate">مدیریت مالی من</span>
          </button>
        </div>

        <AnimatePresence mode="wait" initial={false}>
        <m.div
          key={summaryTab}
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.24 }}
        >
        {summaryTab === "family" ? (
          <div className="relative mt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted sm:text-sm">تراز خالص خانواده · {monthLabel(month.jy, month.jm)}</p>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  remaining > 0
                    ? "bg-income/15 text-income"
                    : remaining < 0
                      ? "bg-expense/15 text-expense"
                      : "bg-raised text-muted"
                }`}
              >
                {remaining > 0 ? "تراز مثبت" : remaining < 0 ? "کسری ماهانه" : "سر‌به‌سر"}
              </span>
            </div>

            <p
              className={`mt-2 font-display text-[2rem] font-bold leading-tight tracking-tight tabular-nums sm:text-[2.6rem] ${
                remaining < 0 ? "text-expense" : "text-fg"
              }`}
            >
              <AnimatedNumber value={remaining} />
              <span className="ms-2 inline-block rounded-lg bg-raised/90 px-2 py-0.5 align-middle text-xs font-medium text-muted sm:text-sm">
                تومان
              </span>
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="rounded-2xl border border-line/70 bg-bg/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">درآمد</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-income/15 text-income">
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-base font-semibold tabular-nums text-income sm:text-lg">
                  <AnimatedNumber value={income} />
                  <span className="ms-1 text-[11px] font-normal text-faint">تومان</span>
                </p>
              </div>

              <div className="rounded-2xl border border-line/70 bg-bg/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">هزینه</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-expense/15 text-expense">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-base font-semibold tabular-nums text-expense sm:text-lg">
                  <AnimatedNumber value={expense} />
                  <span className="ms-1 text-[11px] font-normal text-faint">تومان</span>
                </p>
              </div>
            </div>

            {(income > 0 || expense > 0) && (
              <div className="mt-3.5">
                <div className="flex items-center justify-between text-[11px] text-faint">
                  <span>نسبت مصرف به درآمد</span>
                  <span className="tabular-nums">{formatPlain(spendRatio)}٪</span>
                </div>
                <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-track">
                  <div
                    className={`meter-fill h-full rounded-full ${spendRatio > 90 ? "bg-expense" : "bg-income"}`}
                    style={{ width: `${spendRatio}%` }}
                  />
                </div>
              </div>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line/60 bg-bg/45 px-3.5 py-2.5 text-xs sm:text-sm">
              <div className="flex items-center gap-2 text-muted">
                <CalendarClock className="h-4 w-4 shrink-0 text-faint" />
                <span>بعد از اقساط این ماه</span>
                {dues > 0 ? (
                  <span className="text-[11px] text-faint tabular-nums">({formatToman(dues)})</span>
                ) : null}
              </div>
              <span className={`font-semibold tabular-nums ${after < 0 ? "text-expense" : "text-fg"}`}>
                {formatToman(after)}
              </span>
            </div>

            {board.goal.targetRials > 0 ? (
              <div className="mt-4 rounded-2xl border border-line/60 bg-bg/45 p-3.5">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="flex min-w-0 items-center gap-1.5 font-medium">
                    <Target className="h-4 w-4 shrink-0 text-income" />
                    <span className="truncate">{board.goal.name || "هدف پس‌انداز"}</span>
                  </span>
                  <span className="shrink-0 rounded-full bg-income/15 px-2 py-0.5 text-xs font-semibold tabular-nums text-income">
                    {formatPlain(Math.round(goalPct * 100))}٪
                  </span>
                </div>
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-track">
                  <div className="meter-fill h-full rounded-full bg-income" style={{ width: `${goalPct * 100}%` }} />
                </div>
                <div className="mt-1.5 flex items-center justify-between text-[11px] text-faint tabular-nums">
                  <span>هدف: {formatToman(board.goal.targetRials)}</span>
                  <span>
                    {remaining >= board.goal.targetRials
                      ? "هدف تکمیل شد"
                      : `${formatToman(Math.max(0, board.goal.targetRials - Math.max(0, remaining)))} تا هدف`}
                  </span>
                </div>
              </div>
            ) : isParent(board.me.role) ? (
              <p className="mt-3 text-xs text-faint">
                هدف پس‌انداز در <Link to="/panel" className="underline-offset-4 hover:underline">پنل</Link> تنظیم می‌شود.
              </p>
            ) : null}
          </div>
        ) : (
          <div className="relative mt-5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted sm:text-sm">
                حساب شخصی {board.me.title} · {monthLabel(month.jy, month.jm)}
              </p>
              <span
                className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-medium ${
                  myRemaining > 0
                    ? "bg-income/15 text-income"
                    : myRemaining < 0
                      ? "bg-expense/15 text-expense"
                      : "bg-raised text-muted"
                }`}
              >
                {myRemaining > 0 ? "تراز مثبت" : myRemaining < 0 ? "کسری شخصی" : "بدون مانده"}
              </span>
            </div>

            <p
              className={`mt-2 font-display text-[2rem] font-bold leading-tight tracking-tight tabular-nums sm:text-[2.6rem] ${
                myRemaining < 0 ? "text-expense" : "text-fg"
              }`}
            >
              <AnimatedNumber value={myRemaining} />
              <span className="ms-2 inline-block rounded-lg bg-raised/90 px-2 py-0.5 align-middle text-xs font-medium text-muted sm:text-sm">
                تومان
              </span>
            </p>

            <div className="mt-4 grid grid-cols-2 gap-2.5 sm:gap-3">
              <div className="rounded-2xl border border-line/70 bg-bg/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">درآمد من</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-income/15 text-income">
                    <ArrowDownLeft className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-base font-semibold tabular-nums text-income sm:text-lg">
                  <AnimatedNumber value={myIncome} />
                  <span className="ms-1 text-[11px] font-normal text-faint">تومان</span>
                </p>
              </div>

              <div className="rounded-2xl border border-line/70 bg-bg/60 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted">هزینه من</span>
                  <span className="grid h-7 w-7 place-items-center rounded-full bg-expense/15 text-expense">
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </span>
                </div>
                <p className="mt-2 text-base font-semibold tabular-nums text-expense sm:text-lg">
                  <AnimatedNumber value={myExpense} />
                  <span className="ms-1 text-[11px] font-normal text-faint">تومان</span>
                </p>
                {expense > 0 ? (
                  <p className="mt-0.5 text-[11px] text-faint tabular-nums">
                    {formatPlain(Math.round((myExpense / expense) * 100))}٪ از هزینه خانواده
                  </p>
                ) : null}
              </div>
            </div>

            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => jumpToSection("tag-my-installments")}
                className="press flex w-full items-center justify-between gap-2 rounded-2xl border border-line/60 bg-bg/45 px-3.5 py-2.5 text-right text-xs hover:bg-bg/70 sm:text-sm"
              >
                <span className="text-muted">
                  قسط‌های من ({formatPlain(myInstallments.length)} قسط)
                </span>
                <span className="font-medium tabular-nums text-fg">
                  {myDues > 0 ? `سررسید ${formatToman(myDues)}` : "سررسیدی ندارد"}
                </span>
              </button>

              {myAllowance ? (
                <button
                  type="button"
                  onClick={() => jumpToSection("tag-pocket")}
                  className="press flex w-full items-center justify-between gap-2 rounded-2xl border border-line/60 bg-bg/45 px-3.5 py-2.5 text-right text-xs hover:bg-bg/70 sm:text-sm"
                >
                  <span className="text-muted">پول توجیبی من</span>
                  <span className={`font-medium tabular-nums ${myAllowancePaid ? "text-income" : "text-expense"}`}>
                    {formatToman(myAllowance.monthlyRials)} · {myAllowancePaid ? "واریز شده" : "در انتظار واریز"}
                  </span>
                </button>
              ) : null}

              <div className="flex items-center justify-between gap-2 rounded-2xl border border-line/60 bg-bg/45 px-3.5 py-2.5 text-xs sm:text-sm">
                <span className="text-muted">مانده شخصی بعد از قسط‌ها</span>
                <span className={`font-semibold tabular-nums ${myAfter < 0 ? "text-expense" : "text-fg"}`}>
                  {formatToman(myAfter)}
                </span>
              </div>
            </div>

            {myTopCategories.length > 0 && (
              <div className="mt-4 rounded-2xl border border-line/60 bg-bg/45 p-3.5">
                <p className="mb-2 text-xs font-medium text-muted">بیشترین دسته‌های هزینه من</p>
                <div className="space-y-2">
                  {myTopCategories.map((cat, idx) => (
                    <div key={cat.id} className="text-xs">
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 truncate">
                          <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: chartFill(idx) }} />
                          <span className="truncate">{cat.label}</span>
                        </span>
                        <span className="shrink-0 tabular-nums text-fg">{formatToman(cat.rials)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setFilter("me");
                  jumpToSection("tag-transactions");
                }}
                className="press h-10 rounded-xl border border-line bg-bg/70 px-3 text-xs font-medium text-fg hover:bg-raised"
              >
                فیلتر تراکنش‌های من
              </button>
              <button
                type="button"
                onClick={() => jumpToSection("tag-tx-form")}
                className="press inline-flex h-10 items-center justify-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-medium text-accent-fg"
              >
                <Plus className="h-3.5 w-3.5" />
                ثبت تراکنش من
              </button>
            </div>
          </div>
        )}
        </m.div>
        </AnimatePresence>
      </m.section>

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-md bg-raised/70 p-1" role="group" aria-label="نمای تراکنش‌ها">
        {([
          { id: "all", label: "همه" },
          { id: "public", label: "عمومی" },
          { id: "me", label: "من" },
        ] as const).map((scope) => (
          <button
            key={scope.id}
            type="button"
            aria-pressed={filter === scope.id}
            onClick={() => setFilter(scope.id)}
            className={`press h-10 rounded-md text-sm transition-colors duration-150 ${filter === scope.id ? "bg-surface font-medium text-fg shadow-sm" : "text-muted hover:text-fg"}`}
          >
            {scope.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2 overflow-x-auto pb-1" aria-label="فیلتر بر اساس عضو">
        {board.members.map((m) => (
          <FilterChip key={m.id} active={filter === m.id} onClick={() => setFilter(m.id)}>
            {m.title}
            {m.isMe ? " · من" : ""}
          </FilterChip>
        ))}
      </div>

      <ExpenseInsights board={board} month={month} busy={busy} run={run} />

      <Fold id="tag-monthly-checklist" title="چک‌لیست ماهانه من" hint="کارهای شخصی هر عضو در این ماه" open>
        <FatherChecklist board={board} month={month} busy={busy} run={run} />
      </Fold>

      <Fold title="جستجو" hint="#پول-تو-جیبی · #قسط-های-من">
        <SearchPanel board={board} />
      </Fold>

      <Fold id="tag-tx-form" title="ثبت تراکنش" hint="درآمد یا هزینه، با تاریخ شمسی">
        <TxForm board={board} busy={busy} month={month} onSubmit={(input) => run(() => addTransaction({ data: input }), "تراکنش ثبت شد")} />
      </Fold>

      <Fold title="هزینه بر اساس دسته" hint={filter === "all" ? "کل خانواده" : memberTitle(board, filter)} open>
        {totals.length === 0 ? (
          <p className="text-sm text-muted">در این ماه هزینه‌ای برای این نما نیست.</p>
        ) : (
          <>
            <div className="relative h-52">
              <SpendPie rows={totals} />
              <div className="pointer-events-none absolute inset-0 grid place-items-center">
                <div className="text-center">
                  <p className="text-xs text-faint">جمع هزینه</p>
                  <p className="text-sm font-medium tabular-nums">{formatNumber(expenseVisible)}</p>
                </div>
              </div>
            </div>
            <ul className="mt-2 space-y-3">
              {totals.map((row, index) => (
                <li key={row.id}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: chartFill(index) }} />
                      <CategoryIcon id={row.id} className="h-4 w-4 shrink-0 text-muted" />
                      <span className="truncate">{row.label}</span>
                      <span className="text-faint">#{categoryTag(row.id, board.categories)}</span>
                      {row.count > 1 ? <span className="text-faint">×{formatPlain(row.count)}</span> : null}
                    </span>
                    <span className="flex shrink-0 items-baseline gap-3 tabular-nums">
                      <span>{formatNumber(row.rials)}</span>
                      <span className="w-10 text-left text-faint">{formatPlain(Math.round(row.share * 100))}٪</span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-track">
                    <div className="meter-fill h-full rounded-full" style={{ width: `${row.share * 100}%`, background: chartFill(index) }} />
                  </div>
                </li>
              ))}
            </ul>
          </>
        )}
      </Fold>

      <Fold id="tag-installments" title="اقساط" hint="#اقساط · #قسط-های-من" open>
        <p className="mb-3 text-xs leading-5 text-faint">
          قسط والدین فقط بین خودشان دیده می‌شود. فرزند برای هر قسط عمومی یا خصوصی را انتخاب می‌کند.
          {dues ? ` سررسید قابل مشاهده: ${formatToman(dues)}.` : ""}
        </p>
        <h3 id="tag-my-installments" className="mb-2 text-sm font-medium">
          قسط‌های من
        </h3>
        <InstallmentList
          items={board.installments.filter((item) => item.memberId === board.me.id)}
          empty="قسطی به نام شما نیست."
          board={board}
          month={month}
          busy={busy}
          run={run}
        />
        <h3 className="mb-2 mt-4 text-sm font-medium">بقیهٔ قابل مشاهده</h3>
        <InstallmentList
          items={board.installments.filter((item) => item.memberId !== board.me.id)}
          empty="قسط دیگری برای شما پیدا نیست."
          board={board}
          month={month}
          busy={busy}
          run={run}
        />
        <MotionDetails
          className="fold mt-4"
          summaryClassName="flex cursor-pointer items-center justify-between gap-2 py-2 text-sm font-medium text-muted"
          summary={
            <>
              قسط تازه
              <ChevronDown className="fold-chev h-4 w-4 shrink-0" aria-hidden="true" />
            </>
          }
        >
          <div className="pt-3">
            <InstForm
              board={board}
              busy={busy}
              month={month}
              onSubmit={(input) => run(() => addInstallment({ data: input }), "قسط اضافه شد")}
            />
          </div>
        </MotionDetails>
      </Fold>

      <Fold id="tag-pocket" title="پول تو جیبی" hint="#پول-تو-جیبی">
        <PocketSection board={board} month={month} busy={busy} run={run} />
      </Fold>

      <ComingSoonTeaser canVote={canVote} />

      <Fold id="tag-transactions" title="تراکنش‌ها" hint={`${formatPlain(visible.length + visiblePublicInstallments.length)} مورد در ${filter === "all" ? "همه" : filter === "public" ? "عمومی" : filter === "me" ? "من" : memberTitle(board, filter)} · #دسته‌ها`} open>
        {visiblePublicInstallments.length > 0 ? (
          <section className="mb-4">
            <h3 className="mb-2 text-xs font-medium text-muted">اقساط عمومی</h3>
            <InstallmentList
              items={visiblePublicInstallments}
              empty="قسط عمومی‌ای نیست."
              board={board}
              month={month}
              busy={busy}
              run={run}
            />
          </section>
        ) : null}
        {visible.length === 0 && visiblePublicInstallments.length === 0 ? (
          <p className="text-sm text-muted">در این نما موردی نیست.</p>
        ) : visible.length > 0 ? (
          <>
            {visiblePublicInstallments.length > 0 ? <h3 className="mb-2 text-xs font-medium text-muted">تراکنش‌های ثبت‌شده</h3> : null}
            <ul className="-mx-1">
              {visible.map((tx) => (
                <TxRow key={tx.id} board={board} tx={tx} busy={busy} run={run} />
              ))}
            </ul>
          </>
        ) : null}
      </Fold>
    </>
  );
}

function FilterChip({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`press h-10 shrink-0 rounded-full px-3 text-sm ${active ? "bg-accent text-accent-fg" : "border border-line text-muted"}`}
    >
      {children}
    </button>
  );
}

function Identity() {
  const user = useCurrentUser();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState("");
  const gate = useSyncExternalStore(() => () => {}, hasGateSessionMarker, () => false);
  if (!user) return null;
  const label = user.displayName ?? user.primaryEmail ?? "حساب";
  return (
    <div className="flex items-center gap-2">
      {user.profileImageUrl ? (
        <img src={user.profileImageUrl} alt="" className="h-9 w-9 rounded-full object-cover" />
      ) : (
        <span className="grid h-9 w-9 place-items-center rounded-full bg-raised text-sm">{label.slice(0, 1)}</span>
      )}
      {authEnabled && !gate ? (
        <>
          <button
            type="button"
            disabled={signingOut}
            className="text-xs text-faint underline-offset-4 hover:underline disabled:cursor-wait"
            onClick={() => {
              setSigningOut(true);
              setSignOutError("");
              void signOut(() => {
                void navigate({ to: "/" });
              }).catch((error: unknown) => {
                setSignOutError(messageOf(error));
                setSigningOut(false);
              });
            }}
          >
            {signingOut ? "…" : "خروج"}
          </button>
          {signOutError ? (
            <span role="alert" className="max-w-32 text-[10px] text-expense">
              {signOutError}
            </span>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function MemberSelect({
  board,
  value,
  onChange,
  label,
}: {
  board: Board;
  value: string;
  onChange: (id: string) => void;
  label: string;
}) {
  if (!isParent(board.me.role)) return null;
  return (
    <Field label={label}>
      <select className="field" value={value} onChange={(e) => onChange(e.target.value)}>
        {board.members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.title}
            {m.isMe ? " (من)" : ""}
          </option>
        ))}
      </select>
    </Field>
  );
}

function TxForm({
  board,
  busy,
  month,
  initial,
  onSubmit,
}: {
  board: Board;
  busy: boolean;
  month: { jy: number; jm: number };
  initial?: Tx;
  onSubmit: (input: {
    id?: string;
    kind: Kind;
    rials: number;
    category: string;
    note: string;
    date: string;
    memberId: string;
    payerMemberId: string | null;
    expenseOwnerMemberId: string | null;
  }) => void;
}) {
  const today = currentJalaliMonth();
  const initialJ = initial ? parseGregorianIso(initial.date) : { jy: month.jy, jm: month.jm, jd: Math.min(today.jd, jMonthLength(month.jy, month.jm)) };
  const [kind, setKind] = useState<Kind>(initial?.kind ?? "expense");
  const [amount, setAmount] = useState(initial ? String(initial.rials) : "");
  const [category, setCategory] = useState(initial?.category ?? "food");
  const [note, setNote] = useState(initial?.note ?? "");
  const [memberId, setMemberId] = useState(initial?.memberId ?? board.me.id);
  const [payerMemberId, setPayerMemberId] = useState(initial?.payerMemberId ?? (initial ? "" : board.me.id));
  const [expenseOwnerMemberId, setExpenseOwnerMemberId] = useState<string | null>(
    initial ? initial.expenseOwnerMemberId : board.me.id,
  );
  const [date, setDate] = useState(initialJ);
  const [formError, setFormError] = useState("");
  const cats = categoriesFor(kind, board.categories);

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const rials = parseRials(amount);
        if (!rials) {
          setFormError("مبلغ را به تومان وارد کنید");
          return;
        }
        setFormError("");
        onSubmit({
          id: initial?.id,
          kind,
          rials,
          category: cats.some((c) => c.id === category) ? category : cats[0].id,
          note,
          date: gregorianIso(date.jy, date.jm, date.jd),
          memberId,
          payerMemberId: kind === "expense" ? payerMemberId || null : null,
          expenseOwnerMemberId: kind === "expense" ? expenseOwnerMemberId : null,
        });
        if (!initial) {
          setAmount("");
          setNote("");
        }
      }}
    >
      <div className="grid grid-cols-2 gap-1 rounded-md bg-bg p-1">
        {(["expense", "income"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            className={`press h-10 rounded-sm text-sm ${kind === k ? "bg-raised font-medium" : "text-muted"}`}
            onClick={() => {
              setKind(k);
              const next = categoriesFor(k, board.categories);
              if (!next.some((c) => c.id === category)) setCategory(next[0].id);
            }}
          >
            {k === "expense" ? "هزینه" : "درآمد"}
          </button>
        ))}
      </div>
      <AmountInput value={amount} onChange={setAmount} />
      <Field label="دسته">
        <select className="field" value={cats.some((c) => c.id === category) ? category : cats[0].id} onChange={(e) => setCategory(e.target.value)}>
          {cats.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label} #{c.tag}
            </option>
          ))}
        </select>
      </Field>
      {kind === "income" ? (
        <MemberSelect board={board} value={memberId} onChange={setMemberId} label="درآمد برای" />
      ) : isParent(board.me.role) ? (
        <Field label="پرداخت‌کننده">
          <select
            className="field"
            value={payerMemberId || "unknown"}
            onChange={(event) => {
              const nextPayer = event.target.value === "unknown" ? "" : event.target.value;
              setPayerMemberId(nextPayer);
              if (!initial && !expenseOwnerMemberId) setMemberId(nextPayer || board.me.id);
            }}
          >
            <option value="unknown">ثبت نشده / نامشخص</option>
            {board.members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.title}{member.isMe ? " (من)" : ""}
              </option>
            ))}
          </select>
        </Field>
      ) : (
        <p className="text-sm text-muted">
          پرداخت‌کننده: {initial ? initial.payerMemberId ? memberTitle(board, initial.payerMemberId) : "ثبت نشده" : "شما"}
        </p>
      )}
      {kind === "expense" ? (
        <Field label="این هزینه به عهدهٔ چه کسی است؟">
          <select
            className="field"
            value={expenseOwnerMemberId ?? "shared"}
            onChange={(event) => {
              const nextOwner = event.target.value === "shared" ? null : event.target.value;
              setExpenseOwnerMemberId(nextOwner);
              if (nextOwner) setMemberId(nextOwner);
              else if (!initial) setMemberId(payerMemberId || board.me.id);
            }}
          >
            <option value="shared">مشترک برای کل خانواده</option>
            {board.members
              .filter((member) => board.me.role === "parent" || member.id === board.me.id)
              .map((member) => (
                <option key={member.id} value={member.id}>
                  خصوصی برای {member.title}{member.isMe ? " (من)" : ""}
                </option>
              ))}
          </select>
        </Field>
      ) : null}
      {kind === "expense" ? (
        <p className="-mt-2 text-xs leading-5 text-faint">
          پرداخت‌کننده با صاحبِ هزینه فرق دارد؛ هزینهٔ مشترک بین اعضا تقسیم نمی‌شود.
        </p>
      ) : null}
      <JalaliPicker value={date} onChange={setDate} />
      <Field label="یادداشت">
        <input className="field" value={note} maxLength={140} placeholder="اختیاری" onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button type="submit" disabled={busy} className="press h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
        {initial ? "ذخیره تغییرات" : "ثبت"}
      </button>
      {formError ? <p className="text-sm text-expense">{formError}</p> : null}
    </form>
  );
}

function canEdit(board: Board, memberId: string) {
  return isParent(board.me.role) || board.me.id === memberId;
}

function TxRow({
  board,
  tx,
  busy,
  run,
}: {
  board: Board;
  tx: Tx;
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [editing, setEditing] = useState(false);
  const isPocketPay = tx.id.startsWith("pocketpay:");
  const editable = !isPocketPay && canEdit(board, tx.memberId);
  return (
    <li className="border-b border-line last:border-b-0">
      <MotionDetails
        className="fold"
        summaryClassName="flex cursor-pointer items-center justify-between gap-3 py-3"
        summary={
          <>
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <CategoryIcon id={tx.category} className="h-4 w-4 shrink-0 text-muted" />
                <span className="truncate font-medium">{categoryLabel(tx.category, board.categories)}</span>
              </span>
              <span className="mt-0.5 block truncate text-xs text-faint">
                {tx.kind === "expense"
                  ? `${tx.payerMemberId ? `پرداخت توسط ${memberTitle(board, tx.payerMemberId)}` : "پرداخت‌کننده ثبت نشده"} · ${
                      tx.expenseOwnerMemberId
                        ? `خصوصیِ ${memberTitle(board, tx.expenseOwnerMemberId)}`
                        : "عمومی · مشترک"
                    }`
                  : `شخصیِ ${memberTitle(board, tx.memberId)}`} · {formatJalaliDay(tx.date)}
                {tx.note ? ` · ${tx.note}` : ""}
              </span>
            </span>
            <span className={`shrink-0 text-sm tabular-nums ${tx.kind === "expense" ? "text-expense" : "text-income"}`}>
              {tx.kind === "expense" ? "−" : "+"}
              {formatNumber(tx.rials)}
            </span>
            <ChevronDown className="fold-chev h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
          </>
        }
      >
        {editable ? (
          <div className="flex gap-2 pb-3">
            <button type="button" className="press h-10 rounded-md border border-line px-3 text-sm" onClick={() => setEditing(true)}>
              ویرایش
            </button>
            <button
              type="button"
              className="press h-10 rounded-md border border-line px-3 text-sm text-expense"
              disabled={busy}
              onClick={() => {
                if (!confirm) {
                  setConfirm(true);
                  return;
                }
                void run(() => deleteTransaction({ data: tx.id }), "حذف شد");
              }}
            >
              {confirm ? "حذف شود؟" : "حذف"}
            </button>
          </div>
        ) : (
          <p className="pb-3 text-xs text-faint">
            {isPocketPay ? "این واریز با پرداخت پول توجیبی پیوند دارد و از بخش پول توجیبی مدیریت می‌شود." : "فقط سرپرست یا صاحب تراکنش می‌تواند آن را عوض کند."}
          </p>
        )}
      </MotionDetails>
      <AnimatePresence initial={false}>
      {editing ? (
        <Sheet title="ویرایش تراکنش" onClose={() => setEditing(false)}>
          <TxForm
            board={board}
            busy={busy}
            month={parseGregorianIso(tx.date)}
            initial={tx}
            onSubmit={(input) => {
              void run(() => updateTransaction({ data: input }), "ذخیره شد").then((ok) => {
                if (ok) setEditing(false);
              });
            }}
          />
        </Sheet>
      ) : null}
      </AnimatePresence>
    </li>
  );
}

function InstallmentList({
  items,
  empty,
  board,
  month,
  busy,
  run,
}: {
  items: Installment[];
  empty: string;
  board: Board;
  month: { jy: number; jm: number };
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  if (items.length === 0) return <p className="text-sm text-muted">{empty}</p>;
  return (
    <ul className="space-y-2">
      {items.map((inst) => (
        <InstallmentRow key={inst.id} board={board} inst={inst} month={month} busy={busy} run={run} />
      ))}
    </ul>
  );
}

function InstForm({
  board,
  busy,
  month,
  initial,
  onSubmit,
}: {
  board: Board;
  busy: boolean;
  month: { jy: number; jm: number };
  initial?: Installment;
  onSubmit: (input: {
    id?: string;
    memberId: string;
    title: string;
    monthlyRials: number;
    totalCount: number;
    paidCount: number;
    startJy: number;
    startJm: number;
    note: string;
    visibility: "public" | "private" | "parents";
  }) => void;
}) {
  const [title, setTitle] = useState(initial?.title ?? "");
  const [amount, setAmount] = useState(initial ? String(initial.monthlyRials) : "");
  const [total, setTotal] = useState(initial ? String(initial.totalCount) : "12");
  const [paid, setPaid] = useState(initial ? String(initial.paidCount) : "0");
  const [startJy, setStartJy] = useState(initial?.startJy ?? month.jy);
  const [startJm, setStartJm] = useState(initial?.startJm ?? month.jm);
  const [note, setNote] = useState(initial?.note ?? "");
  const [memberId, setMemberId] = useState(initial?.memberId ?? board.me.id);
  const [visibility, setVisibility] = useState<"public" | "private">(initial?.visibility === "public" ? "public" : "private");
  const [formError, setFormError] = useState("");
  const today = currentJalaliMonth();
  const years = [];
  for (let y = today.jy - 5; y <= today.jy + 3; y += 1) years.push(y);
  const owner = board.members.find((member) => member.id === memberId);
  const childOwner = owner?.generation === "child";

  return (
    <form
      className="space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        const monthlyRials = parseRials(amount);
        const totalCount = Number(total);
        const paidCount = Number(paid);
        if (!title.trim() || !monthlyRials || !Number.isInteger(totalCount) || !Number.isInteger(paidCount)) {
          setFormError("عنوان، مبلغ و تعداد ماه را کامل کنید");
          return;
        }
        setFormError("");
        onSubmit({
          id: initial?.id,
          memberId,
          title,
          monthlyRials,
          totalCount,
          paidCount,
          startJy,
          startJm,
          note,
          visibility: childOwner ? visibility : "parents",
        });
      }}
    >
      <Field label="عنوان قسط">
        <input className="field" value={title} maxLength={40} placeholder="مثلاً وام خودرو" onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <AmountInput value={amount} onChange={setAmount} />
      <div className="grid grid-cols-2 gap-2">
        <Field label="تعداد ماه">
          <input dir="ltr" inputMode="numeric" className="field text-right" value={total} onChange={(e) => setTotal(e.target.value)} />
        </Field>
        <Field label="پرداخت‌شده">
          <input dir="ltr" inputMode="numeric" className="field text-right" value={paid} onChange={(e) => setPaid(e.target.value)} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="ماه شروع">
          <select className="field" value={startJm} onChange={(e) => setStartJm(Number(e.target.value))}>
            {JALALI_MONTHS.map((name, i) => (
              <option key={name} value={i + 1}>
                {name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="سال شروع">
          <select className="field" value={startJy} onChange={(e) => setStartJy(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>
                {formatPlain(y)}
              </option>
            ))}
          </select>
        </Field>
      </div>
      <MemberSelect board={board} value={memberId} onChange={setMemberId} label="قسط به نام چه کسی است؟" />
      {childOwner ? (
        <>
          <Field label="نمایش قسط">
            <select className="field" value={visibility} onChange={(e) => setVisibility(e.target.value as "public" | "private")}>
              <option value="private">خصوصی، فقط خودم</option>
              <option value="public">عمومی، برای همه</option>
            </select>
          </Field>
          <p className="text-xs leading-5 text-faint">خصوصی را هیچ‌کس جز خود فرزند نمی‌بیند، حتی والدین.</p>
        </>
      ) : (
        <p className="text-xs leading-5 text-faint">قسط والد فقط بین پدر و مادر دیده می‌شود.</p>
      )}
      <Field label="یادداشت">
        <input className="field" value={note} maxLength={140} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <button type="submit" disabled={busy} className="press h-11 w-full rounded-md bg-accent text-sm font-medium text-accent-fg disabled:opacity-50">
        {initial ? "ذخیره قسط" : "افزودن قسط"}
      </button>
      {formError ? <p className="text-sm text-expense">{formError}</p> : null}
    </form>
  );
}

function InstallmentRow({
  board,
  inst,
  month,
  busy,
  run,
}: {
  board: Board;
  inst: Installment;
  month: { jy: number; jm: number };
  busy: boolean;
  run: (task: () => Promise<Board>, ok: string) => Promise<boolean>;
}) {
  const state = slotState(inst, month.jy, month.jm);
  const behind = behindCount(inst);
  const left = Math.max(0, inst.totalCount - inst.paidCount);
  const pct = inst.totalCount ? inst.paidCount / inst.totalCount : 0;
  const editable = canEdit(board, inst.memberId);
  const [editing, setEditing] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const tone = state === "paid" ? "text-income" : state === "due" || state === "overdue" ? "text-expense" : "text-faint";

  return (
    <li className="rounded-md border border-line px-3 py-3">
      <MotionDetails
        className="fold"
        summaryClassName="flex cursor-pointer items-start justify-between gap-3"
        summary={
          <>
            <span className="min-w-0">
              <span className="block truncate font-medium">{inst.title}</span>
              <span className="mt-0.5 block text-xs text-faint">
                {memberTitle(board, inst.memberId)} · {slotLabel(state)}
                {inst.visibility === "public" ? " · عمومی" : inst.visibility === "private" ? " · خصوصی" : " · بین والدین"}
                {behind > 1 ? ` · ${formatPlain(behind)} قسط عقب` : ""}
              </span>
            </span>
            <span className={`shrink-0 text-sm tabular-nums ${tone}`}>{formatNumber(inst.monthlyRials)}</span>
            <ChevronDown className="fold-chev mt-1 h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
          </>
        }
      >
        <div className="mt-3">
          <div className="h-1.5 overflow-hidden rounded-full bg-track">
            <div className="meter-fill h-full rounded-full bg-income" style={{ width: `${pct * 100}%` }} />
          </div>
          <p className="mt-1 text-xs text-faint tabular-nums">
            {formatPlain(inst.paidCount)} از {formatPlain(inst.totalCount)} · مانده {formatToman(left * inst.monthlyRials)}
          </p>
          {inst.note ? <p className="mt-1 text-xs text-muted">{inst.note}</p> : null}
          {editable ? (
            <div className="mt-3 flex flex-wrap gap-2">
              {left > 0 ? (
                <button
                  type="button"
                  disabled={busy}
                  className="press h-10 rounded-md bg-accent px-3 text-sm font-medium text-accent-fg disabled:opacity-50"
                  onClick={() => void run(() => payInstallment({ data: inst.id }), "پرداخت قسط ثبت شد")}
                >
                  ثبت یک پرداخت
                </button>
              ) : null}
              <button type="button" className="press h-10 rounded-md border border-line px-3 text-sm" onClick={() => setEditing(true)}>
                ویرایش
              </button>
              <button
                type="button"
                disabled={busy}
                className="press h-10 rounded-md border border-line px-3 text-sm text-expense"
                onClick={() => {
                  if (!confirm) {
                    setConfirm(true);
                    return;
                  }
                  void run(() => deleteInstallment({ data: inst.id }), "قسط حذف شد");
                }}
              >
                {confirm ? "حذف شود؟" : "حذف"}
              </button>
            </div>
          ) : null}
        </div>
      </MotionDetails>
      <AnimatePresence initial={false}>
      {editing ? (
        <Sheet title="ویرایش قسط" onClose={() => setEditing(false)}>
          <InstForm
            board={board}
            busy={busy}
            month={month}
            initial={inst}
            onSubmit={(input) => {
              void run(() => updateInstallment({ data: input }), "قسط ذخیره شد").then((ok) => {
                if (ok) setEditing(false);
              });
            }}
          />
        </Sheet>
      ) : null}
      </AnimatePresence>
    </li>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  const duration = reducedMotion ? 0 : 0.24;

  return (
    <m.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
      className="fixed inset-0 z-40"
    >
      <button type="button" className="absolute inset-0 bg-black/55" aria-label="بستن" onClick={onClose} />
      <m.div
        initial={{ y: reducedMotion ? 0 : 16 }}
        animate={{ y: 0 }}
        exit={{ y: reducedMotion ? 0 : 16 }}
        transition={{ duration, ease: [0.22, 1, 0.36, 1] }}
        className="absolute inset-x-0 bottom-0 max-h-[88dvh] overflow-y-auto rounded-t-3xl border border-line bg-surface px-4 pt-4 pb-6 shadow-panel"
      >
        <div className="mb-3 flex items-center justify-between">
          <h2 className="font-medium">{title}</h2>
          <button type="button" className="text-sm text-muted" onClick={onClose}>
            بستن
          </button>
        </div>
        {children}
      </m.div>
    </m.div>
  );
}
