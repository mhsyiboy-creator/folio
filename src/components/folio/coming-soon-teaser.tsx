import { useEffect, useState } from "react";
import { ChevronDown, Clock3, LockKeyhole, ThumbsUp, Trash2 } from "lucide-react";
import {
  clearComingSoonCountdown,
  loadComingSoonTeaser,
  setComingSoonCountdown,
  toggleComingSoonVote,
} from "@/lib/coming-soon";

type TeaserState = Awaited<ReturnType<typeof loadComingSoonTeaser>>;

function localDateTimeValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
}

function digits(value: number): string {
  return new Intl.NumberFormat("fa-IR", {
    minimumIntegerDigits: 2,
    useGrouping: false,
  }).format(value);
}

function remainingParts(milliseconds: number) {
  const totalSeconds = Math.max(0, Math.floor(milliseconds / 1000));
  return [
    { value: Math.floor(totalSeconds / 86_400), label: "روز" },
    { value: Math.floor((totalSeconds % 86_400) / 3_600), label: "ساعت" },
    { value: Math.floor((totalSeconds % 3_600) / 60), label: "دقیقه" },
    { value: totalSeconds % 60, label: "ثانیه" },
  ];
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : "عملیات انجام نشد. دوباره تلاش کنید.";
}

function releaseDateLabel(value: string | null | undefined): string {
  if (!value) return "تاریخ انتشار اعلام نشده";
  return new Intl.DateTimeFormat("fa-IR", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(value));
}

export function ComingSoonTeaser({ canVote }: { canVote: boolean }) {
  const [state, setState] = useState<TeaserState | null>(null);
  const [loadError, setLoadError] = useState("");
  const [actionError, setActionError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [targetInput, setTargetInput] = useState("");
  const [expanded, setExpanded] = useState(false);

  useEffect(() => {
    let active = true;
    loadComingSoonTeaser()
      .then((next) => {
        if (active) {
          setState(next);
          setCooldown(next.cooldownSeconds);
          if (next.countdownAt) {
            setTargetInput(localDateTimeValue(new Date(next.countdownAt)));
          }
        }
      })
      .catch((error: unknown) => {
        if (active) setLoadError(errorText(error));
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(Date.now());
      setCooldown((value) => Math.max(0, value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = window.setTimeout(() => setMessage(""), 3500);
    return () => window.clearTimeout(timer);
  }, [message]);

  async function toggleVote() {
    setBusy(true);
    setActionError("");
    setMessage("");
    try {
      const next = await toggleComingSoonVote();
      setState(next);
      setCooldown(next.cooldownSeconds);
      if (next.cooldownBlocked) {
        setMessage(`برای تغییر دوباره ${digits(next.cooldownSeconds)} ثانیه صبر کنید.`);
      } else {
        setMessage(next.voted ? "علاقه شما ثبت شد." : "رأی شما برداشته شد.");
      }
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function saveCountdown(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setActionError("");
    setMessage("");
    try {
      const target = new Date(targetInput);
      const next = await setComingSoonCountdown({
        data: { targetAt: target.toISOString() },
      });
      setState(next);
      setMessage("زمان معرفی ذخیره شد.");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  async function clearCountdown() {
    setBusy(true);
    setActionError("");
    setMessage("");
    try {
      const next = await clearComingSoonCountdown();
      setState(next);
      setTargetInput("");
      setMessage("شمارش معکوس حذف شد.");
    } catch (error) {
      setActionError(errorText(error));
    } finally {
      setBusy(false);
    }
  }

  const countdownMs = state?.countdownAt
    ? Math.max(0, Date.parse(state.countdownAt) - now)
    : null;

  return (
    <section
      aria-labelledby="coming-soon-title"
      className="group relative my-4 overflow-hidden rounded-[28px] border border-white/10 bg-gradient-to-br from-surface/95 via-surface/90 to-raised/85 p-4 shadow-[0_14px_42px_rgba(0,0,0,0.26)] backdrop-blur-xl transition-colors duration-300 hover:border-income/30 sm:p-5"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -left-16 h-52 w-52 rounded-full bg-income/12 blur-3xl transition-opacity duration-300 group-hover:opacity-90"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-income/45 to-transparent"
      />
      <div className="relative">
        <div className="flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            {expanded ? (
              <p className="text-[11px] font-semibold tracking-[0.12em] text-income">
                COMING SOON <span className="px-1 text-income/50">·</span> به‌زودی
              </p>
            ) : null}
            <h2
              id="coming-soon-title"
              className="break-words font-display text-base font-semibold leading-6 text-fg sm:text-lg"
            >
              گزارش هوشمند خانواده
            </h2>
            <p className="mt-1 break-words text-xs leading-5 text-faint">
              <span className="text-muted">انتشار هدف:</span>{" "}
              {state ? releaseDateLabel(state.countdownAt) : loadError ? "زمان انتشار در دسترس نیست" : "در حال بارگذاری…"}
            </p>
          </div>
          <div className="flex shrink-0 flex-col items-end gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-bg/50 px-2.5 py-1 text-[10px] font-medium text-muted shadow-sm sm:text-[11px]">
              <LockKeyhole className="h-3 w-3 text-income/80" aria-hidden="true" />
              در حال ساخت - نسخه بعدی
            </span>
            <button
              type="button"
              aria-expanded={expanded}
              aria-controls="coming-soon-details"
              aria-label={expanded ? "بستن جزئیات قابلیت" : "نمایش جزئیات قابلیت"}
              onClick={() => setExpanded((value) => !value)}
              className="press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-income/20 bg-income/10 px-3 text-xs font-medium text-income transition hover:border-income/40 hover:bg-income/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-income/70 focus-visible:ring-offset-2 focus-visible:ring-offset-surface"
            >
              <span>{expanded ? "بستن" : "جزئیات"}</span>
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`}
                aria-hidden="true"
              />
            </button>
          </div>
        </div>

        <div
          id="coming-soon-details"
          aria-hidden={!expanded}
          inert={!expanded}
          className={`grid overflow-hidden transition-[grid-template-rows,opacity] duration-[260ms] ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${
            expanded ? "grid-rows-[1fr] opacity-100" : "pointer-events-none grid-rows-[0fr] opacity-0"
          }`}
        >
          <div className="min-h-0 overflow-hidden">
            <div className="border-t border-white/8 pt-4">
              <div className="relative mt-1 h-32 overflow-hidden rounded-2xl border border-white/10 bg-bg/45 shadow-inner">
                <div aria-hidden="true" className="absolute inset-0 p-3 blur-[2px]">
                  <div className="flex h-full gap-3">
                    <div className="flex flex-1 flex-col justify-between rounded-xl border border-line/80 bg-surface/90 p-3">
                      <span className="text-xs text-muted">گزارش ماهانه</span>
                      <div className="flex h-12 items-end gap-1.5">
                        {[38, 64, 48, 82, 57, 94, 70].map((height, index) => (
                          <span
                            key={index}
                            className="flex-1 rounded-t bg-gradient-to-t from-income/40 to-income/90"
                            style={{ height: `${height}%` }}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="flex w-28 flex-col justify-center gap-2 rounded-xl border border-line/80 bg-surface/90 p-3">
                      <span className="h-2 w-14 rounded bg-muted/50" />
                      <span className="h-4 w-20 rounded bg-income/50" />
                      <span className="h-2 w-16 rounded bg-muted/35" />
                    </div>
                  </div>
                </div>
                <div className="absolute inset-0 grid place-items-center bg-bg/20 backdrop-blur-[2px]">
                  <span className="rounded-full border border-white/15 bg-surface/75 px-3 py-1.5 text-xs text-fg shadow-lg">
                    پیش‌نمایش قابلیت آینده
                  </span>
                </div>
              </div>

              <p className="mt-3 text-sm leading-6 text-muted">
                روند هزینه‌ها و پیشنهادهای کاربردی خانواده را در یک نگاه ببینید.
              </p>

              <div className="mt-4 flex flex-wrap items-center gap-3">
                {canVote ? (
                  <button
                    type="button"
                    onClick={() => void toggleVote()}
                    disabled={busy || cooldown > 0}
                    aria-pressed={state?.voted ?? false}
                    className="press inline-flex min-h-11 items-center gap-2 rounded-full bg-income px-4 py-2 text-sm font-semibold text-bg shadow-[0_0_22px_rgba(143,191,163,0.16)] transition duration-200 hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-income focus-visible:ring-offset-2 focus-visible:ring-offset-surface disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    <ThumbsUp
                      className="h-4 w-4"
                      fill={state?.voted ? "currentColor" : "none"}
                      aria-hidden="true"
                    />
                    <span>منم میخوام!</span>
                    <span className="min-w-6 rounded-full bg-bg/15 px-1.5 text-center tabular-nums">
                      {digits(state?.count ?? 3)}
                    </span>
                  </button>
                ) : (
                  <div className="inline-flex min-h-11 items-center gap-2 rounded-full border border-line bg-raised/60 px-4 py-2 text-sm text-muted">
                    <ThumbsUp className="h-4 w-4" aria-hidden="true" />
                    <span>منم میخوام!</span>
                    <span className="min-w-6 rounded-full bg-income/15 px-1.5 text-center tabular-nums text-income">
                      {digits(state?.count ?? 3)}
                    </span>
                  </div>
                )}
                {cooldown > 0 && canVote ? (
                  <p role="status" className="text-xs text-muted">
                    برای تغییر دوباره {digits(cooldown)} ثانیه صبر کنید.
                  </p>
                ) : null}
                {!canVote ? (
                  <p className="text-xs text-faint">برای ثبت علاقه، با حساب کاربری وارد شوید.</p>
                ) : null}
                {busy ? <span className="text-xs text-muted">در حال ذخیره…</span> : null}
              </div>

              {state?.countdownAt ? (
                <div className="mt-4 rounded-2xl border border-white/8 bg-bg/35 p-3.5 shadow-inner">
                  <div className="flex items-center gap-2 text-xs text-muted">
                    <Clock3 className="h-4 w-4 text-income" aria-hidden="true" />
                    <span>زمان باقی‌مانده تا انتشار</span>
                  </div>
                  {countdownMs !== null && countdownMs > 0 ? (
                    <div className="mt-2 grid grid-cols-4 gap-2">
                      {remainingParts(countdownMs).map(({ value, label }) => (
                        <div
                          key={label}
                          className="rounded-xl border border-white/5 bg-gradient-to-b from-surface/90 to-surface/55 px-2 py-2 text-center"
                        >
                          <p className="font-display text-lg font-semibold tabular-nums text-income">
                            {digits(value)}
                          </p>
                          <p className="text-[10px] text-faint">{label}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="mt-2 text-sm font-medium text-income">
                      زمان معرفی این قابلیت فرا رسیده است.
                    </p>
                  )}
                </div>
              ) : (
                <p className="mt-3 text-xs text-faint">زمان انتشار هنوز اعلام نشده است.</p>
              )}

              {state?.isAdmin ? (
                <form
                  onSubmit={(event) => void saveCountdown(event)}
                  className="mt-4 rounded-2xl border border-income/20 bg-bg/35 p-3.5 shadow-inner"
                >
                  <label className="block text-xs font-medium text-muted" htmlFor="coming-soon-countdown">
                    مدیریت شمارش معکوس
                  </label>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <input
                      id="coming-soon-countdown"
                      type="datetime-local"
                      required
                      min={localDateTimeValue(new Date(now))}
                      value={targetInput}
                      onChange={(event) => setTargetInput(event.target.value)}
                      className="field min-w-0 flex-1"
                    />
                    <button
                      type="submit"
                      disabled={busy || !targetInput}
                      className="press min-h-11 rounded-xl bg-raised px-3 text-xs font-medium text-fg transition hover:bg-line focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-income/70 disabled:opacity-50"
                    >
                      تنظیم
                    </button>
                    <button
                      type="button"
                      onClick={() => void clearCountdown()}
                      disabled={busy || !state.countdownAt}
                      aria-label="حذف شمارش معکوس"
                      className="press grid min-h-11 w-11 place-items-center rounded-xl border border-line text-muted transition hover:border-expense/40 hover:bg-expense/10 hover:text-expense focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-income/70 disabled:opacity-50"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </form>
              ) : null}

              {message ? (
                <p role="status" className="mt-3 text-xs text-income">
                  {message}
                </p>
              ) : null}
              {actionError || loadError ? (
                <p role="alert" className="mt-3 text-xs text-expense">
                  {actionError || loadError}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
