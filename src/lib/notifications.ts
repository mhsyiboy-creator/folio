import { toast } from "sonner";
import {
  JALALI_MONTHS,
  behindCount,
  currentJalaliMonth,
  formatPlain,
  formatToman,
  slotState,
  sumKind,
  type Board,
  inJalaliMonth,
} from "@/lib/budget/model";
import {
  reconcileNotificationArchive,
  type NotificationArchiveState,
} from "@/lib/notification-archive";

export type NotificationLevel = "warning" | "info" | "success";

export type AppNotification = {
  id: string;
  title: string;
  body: string;
  level: NotificationLevel;
  anchor?: string;
  createdAt: number;
};

export type BrowserPermissionState = NotificationPermission | "unsupported";

const READ_KEY = "folio.notifications.read.v1";
const BROWSER_PREF_KEY = "folio.notifications.browser.v1";
const ACTIVITY_KEY = "folio.notifications.activity.v1";
const ACTIVE_HISTORY_KEY = "folio.notifications.active.v1";
const ARCHIVE_KEY = "folio.notifications.archive.v1";

function isAppNotification(value: unknown): value is AppNotification {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<AppNotification>;
  return (
    typeof item.id === "string" &&
    typeof item.title === "string" &&
    typeof item.body === "string" &&
    (item.level === "warning" || item.level === "info" || item.level === "success") &&
    typeof item.createdAt === "number" &&
    Number.isFinite(item.createdAt) &&
    (item.anchor === undefined || typeof item.anchor === "string")
  );
}

function loadStoredNotifications(key: string): AppNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isAppNotification) : [];
  } catch {
    return [];
  }
}

function saveNotificationArchiveState(
  state: NotificationArchiveState<AppNotification>,
): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(ACTIVE_HISTORY_KEY, JSON.stringify(state.active));
    window.localStorage.setItem(ARCHIVE_KEY, JSON.stringify(state.archived));
  } catch {
    /* ignore storage errors */
  }
}

export function loadNotificationArchiveState(): NotificationArchiveState<AppNotification> {
  return reconcileNotificationArchive(
    [],
    loadStoredNotifications(ACTIVE_HISTORY_KEY),
    loadStoredNotifications(ARCHIVE_KEY),
  );
}

export function reconcileStoredNotifications(
  current: AppNotification[],
  now = Date.now(),
): NotificationArchiveState<AppNotification> {
  const state = reconcileNotificationArchive(
    current,
    loadStoredNotifications(ACTIVE_HISTORY_KEY),
    loadStoredNotifications(ARCHIVE_KEY),
    now,
  );
  saveNotificationArchiveState(state);
  return state;
}

export function isBrowserNotificationSupported(): boolean {
  return typeof window !== "undefined" && "Notification" in window;
}

export function getBrowserNotificationStatus(): BrowserPermissionState {
  if (!isBrowserNotificationSupported()) return "unsupported";
  try {
    return window.Notification.permission;
  } catch {
    return "unsupported";
  }
}

export function isBrowserNotificationEnabled(): boolean {
  if (getBrowserNotificationStatus() !== "granted") return false;
  try {
    return window.localStorage.getItem(BROWSER_PREF_KEY) !== "0";
  } catch {
    return true;
  }
}

export function setBrowserNotificationPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(BROWSER_PREF_KEY, enabled ? "1" : "0");
  } catch {
    /* ignore storage errors */
  }
}

export async function requestBrowserNotificationPermission(): Promise<BrowserPermissionState> {
  if (!isBrowserNotificationSupported()) return "unsupported";
  try {
    if (window.Notification.permission === "granted") {
      setBrowserNotificationPreference(true);
      return "granted";
    }
    const res = await new Promise<NotificationPermission>((resolve) => {
      const maybePromise = window.Notification.requestPermission((perm) => resolve(perm));
      if (maybePromise && typeof maybePromise.then === "function") {
        maybePromise.then(resolve).catch(() => resolve("denied"));
      }
    });
    if (res === "granted") {
      setBrowserNotificationPreference(true);
    }
    return res;
  } catch {
    return "denied";
  }
}

export async function dispatchBrowserNotification(title: string, body: string): Promise<boolean> {
  if (!isBrowserNotificationEnabled()) return false;
  try {
    if ("serviceWorker" in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg && typeof reg.showNotification === "function") {
        const tag = `folio-${Date.now()}`;
        await reg.showNotification(title, {
          body,
          icon: "/gemini-svg.svg",
          badge: "/gemini-svg.svg",
          dir: "rtl",
          lang: "fa",
          tag,
        });
        window.setTimeout(() => {
          void reg.getNotifications({ tag }).then((notifications) => {
            notifications.forEach((notification) => notification.close());
          });
        }, 5000);
        return true;
      }
    }
  } catch {
    /* fall back to window.Notification */
  }

  try {
    const notification = new window.Notification(title, {
      body,
      icon: "/gemini-svg.svg",
      dir: "rtl",
      lang: "fa",
    });
    window.setTimeout(() => notification.close(), 5000);
    return true;
  } catch {
    return false;
  }
}

export function loadReadNotificationIds(): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.localStorage.getItem(READ_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed.filter((x) => typeof x === "string")) : new Set();
  } catch {
    return new Set();
  }
}

export function saveReadNotificationIds(ids: Set<string>): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(READ_KEY, JSON.stringify([...ids].slice(-100)));
  } catch {
    /* ignore */
  }
}

export function loadActivityNotifications(): AppNotification[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACTIVITY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function pushActivityNotification(title: string, body: string, level: NotificationLevel = "success"): AppNotification[] {
  const item: AppNotification = {
    id: `act-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title,
    body,
    level,
    createdAt: Date.now(),
  };
  const next = [item, ...loadActivityNotifications()].slice(0, 15);
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVITY_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
  }
  return next;
}

export function clearActivityNotifications(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACTIVITY_KEY);
    const state = loadNotificationArchiveState();
    saveNotificationArchiveState({
      ...state,
      active: state.active.filter((item) => !item.id.startsWith("act-")),
    });
  } catch {
    /* ignore */
  }
}

export function notifyUserAction(title: string, body?: string, level: NotificationLevel = "success") {
  if (level === "warning") {
    toast.warning(title, { description: body });
  } else if (level === "info") {
    toast.info(title, { description: body });
  } else {
    toast.success(title, { description: body });
  }
  void dispatchBrowserNotification(title, body ?? "ثبت در دفتر بودجه فولیو");
}

export function buildSmartNotifications(board: Board): AppNotification[] {
  const today = currentJalaliMonth();
  const list: AppNotification[] = [];
  const now = Date.now();

  for (const inst of board.installments) {
    const state = slotState(inst, today.jy, today.jm, today);
    const behind = behindCount(inst, today);
    if (state === "overdue" || behind > 1) {
      list.push({
        id: `inst-overdue-${inst.id}-${today.jy}-${today.jm}`,
        title: `قسط معوق: ${inst.title}`,
        body: `${formatPlain(behind)} قسط عقب‌افتاده (${formatToman(inst.monthlyRials)} ماهانه)`,
        level: "warning",
        anchor: inst.memberId === board.me.id ? "tag-my-installments" : "tag-installments",
        createdAt: now,
      });
    } else if (state === "due") {
      list.push({
        id: `inst-due-${inst.id}-${today.jy}-${today.jm}`,
        title: `سررسید قسط این ماه: ${inst.title}`,
        body: `مبلغ ${formatToman(inst.monthlyRials)} آماده پرداخت است.`,
        level: "info",
        anchor: inst.memberId === board.me.id ? "tag-my-installments" : "tag-installments",
        createdAt: now,
      });
    }
  }

  for (const allow of board.allowances) {
    const paid = board.allowancePayments.some(
      (p) => p.allowanceId === allow.id && p.jy === today.jy && p.jm === today.jm,
    );
    if (!paid) {
      const child = board.members.find((m) => m.id === allow.childId);
      list.push({
        id: `allow-unpaid-${allow.id}-${today.jy}-${today.jm}`,
        title: `پول توجیبی ${child?.title ?? "فرزند"}`,
        body: `واریز این ماه (${formatToman(allow.monthlyRials)}) هنوز ثبت نشده است.`,
        level: "info",
        anchor: "tag-pocket",
        createdAt: now,
      });
    }
  }

  const monthTx = board.transactions.filter((tx) => inJalaliMonth(tx.date, today.jy, today.jm));
  const income = sumKind(monthTx, "income");
  const expense = sumKind(monthTx, "expense");
  const remaining = income - expense;

  if (remaining < 0) {
    list.push({
      id: `budget-negative-${today.jy}-${today.jm}`,
      title: "تراز این ماه منفی شده است",
      body: `هزینه‌ها ${formatToman(Math.abs(remaining))} بیشتر از درآمد این ماه است.`,
      level: "warning",
      createdAt: now,
    });
  } else if (income > 0 && expense / income >= 0.85) {
    list.push({
      id: `budget-high-${today.jy}-${today.jm}`,
      title: "مصرف بالای بودجه ماهانه",
      body: `${formatPlain(Math.round((expense / income) * 100))}٪ از درآمد این ماه هزینه شده است.`,
      level: "warning",
      createdAt: now,
    });
  }

  if (board.goal.targetRials > 0 && remaining >= board.goal.targetRials) {
    list.push({
      id: `goal-reached-${today.jy}-${today.jm}`,
      title: `هدف «${board.goal.name || "پس‌انداز"}» محقق شد`,
      body: `مانده این ماه به ${formatToman(remaining)} رسید.`,
      level: "success",
      createdAt: now,
    });
  }

  const isParentOrAdmin = board.me.isAdmin || board.me.role === "parent" || board.me.generation === "parent";

  if (isParentOrAdmin) {
    const pendingReqs = board.approvalRequests.filter((r) => r.status === "pending");
    for (const req of pendingReqs) {
      if (!board.me.isAdmin && req.requestType !== "allowance_request") continue;
      const summary =
        req.requestType === "allowance_request"
          ? `درخواست پول توجیبی ${formatToman(req.payload.rials ?? 0)} (${JALALI_MONTHS[(req.payload.jm ?? 1) - 1] ?? ""})`
          : req.requestType === "member_profile"
            ? `تغییر نام/نقش (${req.payload.title ?? ""})`
            : `تغییر هشتگ #${req.payload.hashtag ?? ""}`;
      list.unshift({
        id: `approval-pending-${req.id}`,
        title:
          req.requestType === "allowance_request"
            ? `درخواست پول توجیبی از ${req.requesterTitle}`
            : `درخواست تایید از ${req.requesterTitle}`,
        body: `${summary} — در پنل کاربری بررسی کنید.`,
        level: "info",
        createdAt: now,
      });
    }
  }

  for (const req of board.approvalRequests) {
    if (req.requesterMemberId !== board.me.id) continue;
    if (req.status === "approved") {
      const isAllowance = req.requestType === "allowance_request";
      list.unshift({
        id: `approval-ok-${req.id}`,
        title: isAllowance ? "پول توجیبی شما تایید و واریز شد" : "درخواست شما توسط ادمین تایید شد",
        body: isAllowance
          ? `مبلغ ${formatToman(req.payload.rials ?? 0)} برای ${JALALI_MONTHS[(req.payload.jm ?? 1) - 1] ?? ""} تایید و ثبت شد.`
          : req.requestType === "member_profile"
            ? `تغییر نام/نقش به «${req.payload.title ?? ""}» اعمال شد.`
            : `هشتگ #${req.payload.hashtag ?? ""} اعمال شد.`,
        level: "success",
        anchor: isAllowance ? "tag-pocket" : undefined,
        createdAt: now,
      });
    } else if (req.status === "rejected") {
      const isAllowance = req.requestType === "allowance_request";
      list.push({
        id: `approval-rej-${req.id}`,
        title: isAllowance ? "درخواست پول توجیبی رد شد" : "درخواست شما توسط ادمین رد شد",
        body: isAllowance
          ? `درخواست ${formatToman(req.payload.rials ?? 0)} تایید نشد.`
          : req.requestType === "member_profile"
            ? `درخواست تغییر نام/نقش (${req.payload.title ?? ""})`
            : `درخواست هشتگ #${req.payload.hashtag ?? ""}`,
        level: "warning",
        createdAt: now,
      });
    }
  }

  return list;
}
