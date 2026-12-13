import { useEffect, useMemo, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Bell, BellRing, CheckCheck, ChevronDown, Info, Sparkles, TriangleAlert, X } from "lucide-react";
import { MotionDetails } from "@/components/ui/motion-details";
import {
  clearActivityNotifications,
  dispatchBrowserNotification,
  getBrowserNotificationStatus,
  isBrowserNotificationEnabled,
  loadNotificationArchiveState,
  loadReadNotificationIds,
  notifyUserAction,
  reconcileStoredNotifications,
  requestBrowserNotificationPermission,
  saveReadNotificationIds,
  setBrowserNotificationPreference,
  type AppNotification,
  type BrowserPermissionState,
} from "@/lib/notifications";
import { NOTIFICATION_ARCHIVE_AFTER_MS } from "@/lib/notification-archive";
import { formatPlain } from "@/lib/budget/model";

export function NotificationsBell({
  smartNotifications,
  activityNotifications,
  onClearActivity,
}: {
  smartNotifications: AppNotification[];
  activityNotifications: AppNotification[];
  onClearActivity: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [readIds, setReadIds] = useState<Set<string>>(() => loadReadNotificationIds());
  const [perm, setPerm] = useState<BrowserPermissionState>(() => getBrowserNotificationStatus());
  const [browserEnabled, setBrowserEnabled] = useState<boolean>(() => isBrowserNotificationEnabled());
  const [archiveState, setArchiveState] = useState(loadNotificationArchiveState);

  const currentNotifications = useMemo(
    () => [...smartNotifications, ...activityNotifications],
    [smartNotifications, activityNotifications],
  );
  const allNotifications = archiveState.active;
  const archivedNotifications = archiveState.archived;

  useEffect(() => {
    setArchiveState(reconcileStoredNotifications(currentNotifications));
  }, [currentNotifications]);

  useEffect(() => {
    const nextArchiveAt = archiveState.active.reduce(
      (earliest, item) =>
        Math.min(earliest, item.createdAt + NOTIFICATION_ARCHIVE_AFTER_MS),
      Number.POSITIVE_INFINITY,
    );
    if (!Number.isFinite(nextArchiveAt)) return;

    const timer = window.setTimeout(() => {
      setArchiveState(reconcileStoredNotifications([]));
    }, Math.max(0, nextArchiveAt - Date.now()));
    return () => window.clearTimeout(timer);
  }, [archiveState.active]);

  const unreadCount = useMemo(
    () => allNotifications.filter((n) => !readIds.has(n.id)).length,
    [allNotifications, readIds],
  );

  function markRead(id: string) {
    setReadIds((prev) => {
      if (prev.has(id)) return prev;
      const next = new Set(prev);
      next.add(id);
      saveReadNotificationIds(next);
      return next;
    });
  }

  function markAllRead() {
    const next = new Set(readIds);
    for (const item of allNotifications) next.add(item.id);
    setReadIds(next);
    saveReadNotificationIds(next);
  }

  async function handleEnableBrowser() {
    const result = await requestBrowserNotificationPermission();
    setPerm(result);
    if (result === "granted") {
      setBrowserEnabled(true);
      const sent = await dispatchBrowserNotification(
        "اعلان‌های فولیو فعال شد",
        "سررسید اقساط و رویدادهای مالی روی این دستگاه نمایش داده می‌شوند.",
      );
      if (!sent) {
        notifyUserAction("اعلان‌های درون‌برنامه‌ای فعال است");
      }
    } else if (result === "denied") {
      setBrowserEnabled(false);
      notifyUserAction("دسترسی اعلان در مرورگر مسدود است", "از تنظیمات مرورگر اجازه اعلان بدهید.", "warning");
    } else {
      notifyUserAction("اعلان مرورگر پشتیبانی نمی‌شود", "اعلان‌های درون‌برنامه‌ای همچنان فعال هستند.", "info");
    }
  }

  function toggleBrowserPref() {
    const next = !browserEnabled;
    setBrowserEnabled(next);
    setBrowserNotificationPreference(next);
    if (next) {
      void dispatchBrowserNotification("اعلان آزمایشی فولیو", "نوتیفیکیشن دستگاه شما به درستی کار می‌کند.");
      notifyUserAction("اعلان دستگاه فعال شد");
    }
  }

  function handleItemClick(item: AppNotification) {
    markRead(item.id);
    if (item.anchor) {
      setOpen(false);
      setTimeout(() => {
        const el = document.getElementById(item.anchor!);
        if (el) {
          if (el instanceof HTMLDetailsElement) el.open = true;
          el.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }, 120);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="اعلان‌ها"
          className="press relative grid h-10 w-10 shrink-0 place-items-center rounded-md border border-line bg-surface/80 text-fg hover:bg-raised"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 ? (
            <span className="absolute -top-1 -left-1 grid min-w-[1.15rem] h-[1.15rem] place-items-center rounded-full bg-expense px-1 text-[10px] font-bold leading-none text-bg tabular-nums">
              {unreadCount > 9 ? "+۹" : formatPlain(unreadCount)}
            </span>
          ) : null}
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="modal-overlay fixed inset-0 z-40 bg-black/65 backdrop-blur-xs" />
        <Dialog.Content
          dir="rtl"
          className="modal-panel fixed right-0 bottom-0 left-0 z-50 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-[24px] border border-b-0 border-line bg-surface shadow-2xl sm:top-1/2 sm:right-auto sm:bottom-auto sm:left-1/2 sm:w-[28rem] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card sm:border-b"
        >
          <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5 sm:py-4">
            <div className="flex items-center gap-2.5">
              <span className="grid h-8 w-8 place-items-center rounded-full bg-raised text-income">
                <BellRing className="h-4 w-4" />
              </span>
              <div>
                <Dialog.Title className="font-display text-base font-semibold">مرکز اعلان‌ها</Dialog.Title>
                <Dialog.Description className="text-xs text-faint">
                  {unreadCount > 0 ? `${formatPlain(unreadCount)} اعلان خوانده‌نشده` : "همه اعلان‌ها خوانده شده‌اند"}
                </Dialog.Description>
              </div>
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="بستن"
                className="press grid h-9 w-9 place-items-center rounded-md border border-line text-muted hover:text-fg"
              >
                <X className="h-4 w-4" />
              </button>
            </Dialog.Close>
          </div>

          <div className="border-b border-line bg-bg/50 px-4 py-3 sm:px-5">
            <div className="flex items-start justify-between gap-3 sm:items-center">
              <div className="min-w-0">
                <p className="text-xs font-medium text-fg">اعلان روی موبایل و دسکتاپ</p>
                <p className="text-[11px] text-faint">
                  {perm === "granted"
                    ? browserEnabled
                      ? "فعال روی این دستگاه"
                      : "موقتاً غیرفعال"
                    : perm === "denied"
                      ? "مسدود در مرورگر (درون‌برنامه‌ای فعال است)"
                      : perm === "unsupported"
                        ? "اعلان مرورگر پشتیبانی نمی‌شود (درون‌برنامه‌ای فعال است)"
                        : "برای دریافت هشدار سررسید اقساط فعال کنید"}
                </p>
              </div>
              {perm === "granted" ? (
                <button
                  type="button"
                  onClick={toggleBrowserPref}
                  className={`press h-8 shrink-0 rounded-full px-3 text-xs font-medium ${
                    browserEnabled ? "bg-income/20 text-income" : "border border-line text-muted"
                  }`}
                >
                  {browserEnabled ? "فعال · تست" : "روشن کردن"}
                </button>
              ) : perm === "default" ? (
                <button
                  type="button"
                  onClick={() => void handleEnableBrowser()}
                  className="press h-8 shrink-0 rounded-full bg-accent px-3 text-xs font-medium text-accent-fg"
                >
                  فعال‌سازی
                </button>
              ) : null}
            </div>
          </div>

          <div className="flex-1 space-y-2 overflow-y-auto p-4">
            {allNotifications.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-muted">فعلاً اعلان جدیدی ندارید.</p>
                <p className="mt-1 text-xs text-faint">هشدار سررسید اقساط و تغییرات بودجه اینجا نمایش داده می‌شود.</p>
              </div>
            ) : (
              allNotifications.map((item) => {
                const isRead = readIds.has(item.id);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleItemClick(item)}
                    className={`press flex w-full items-start gap-3 rounded-2xl border p-3 text-right transition-colors ${
                      isRead
                        ? "border-line/60 bg-bg/30 opacity-75"
                        : "border-line bg-raised/60 hover:bg-raised"
                    }`}
                  >
                    <span
                      className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ${
                        item.level === "warning"
                          ? "bg-expense/15 text-expense"
                          : item.level === "success"
                            ? "bg-income/15 text-income"
                            : "bg-accent/15 text-accent"
                      }`}
                    >
                      {item.level === "warning" ? (
                        <TriangleAlert className="h-4 w-4" />
                      ) : item.level === "success" ? (
                        <Sparkles className="h-4 w-4" />
                      ) : (
                        <Info className="h-4 w-4" />
                      )}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium text-fg">{item.title}</span>
                        {!isRead ? <span className="h-2 w-2 shrink-0 rounded-full bg-income" /> : null}
                      </span>
                      <span className="mt-0.5 block text-xs leading-5 text-muted">{item.body}</span>
                    </span>
                  </button>
                );
              })
            )}
            <MotionDetails
              className="fold mt-4 rounded-xl border border-line bg-bg/40"
              summaryClassName="flex cursor-pointer items-center justify-between gap-3 px-3 py-3 text-sm font-medium text-fg"
              summary={
                <>
                  <span>
                    آرشیو اعلانات
                    <span className="mr-2 text-xs text-faint">{formatPlain(archivedNotifications.length)}</span>
                  </span>
                  <ChevronDown className="fold-chev h-4 w-4 shrink-0 text-faint" aria-hidden="true" />
                </>
              }
            >
              <div className="space-y-2 border-t border-line p-3">
                {archivedNotifications.length === 0 ? (
                  <p className="py-3 text-center text-xs text-faint">
                    هنوز اعلانی آرشیو نشده است.
                  </p>
                ) : (
                  archivedNotifications.map((item) => (
                    <article
                      key={item.id}
                      className="rounded-xl border border-line/60 bg-surface/70 p-3 opacity-75"
                    >
                      <p className="text-sm font-medium text-fg">{item.title}</p>
                      <p className="mt-1 text-xs leading-5 text-muted">{item.body}</p>
                    </article>
                  ))
                )}
              </div>
            </MotionDetails>
          </div>

          {allNotifications.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-line px-4 py-3 text-xs">
              <button
                type="button"
                onClick={markAllRead}
                className="inline-flex items-center gap-1.5 text-muted hover:text-fg"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                خواندن همه
              </button>
              {allNotifications.some((item) => item.id.startsWith("act-")) ? (
                <button
                  type="button"
                  onClick={() => {
                    clearActivityNotifications();
                    onClearActivity();
                  }}
                  className="text-faint hover:text-expense"
                >
                  پاک کردن تاریخچه
                </button>
              ) : null}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
