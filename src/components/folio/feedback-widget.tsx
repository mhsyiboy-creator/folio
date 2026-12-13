import { useRef, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { MessageSquareText, Send, X } from "lucide-react";
import { submitFeedback } from "@/lib/budget/server";
import { MotionCollapse } from "@/components/ui/motion-details";

function messageOf(error: unknown) {
  return error instanceof Error && error.message
    ? error.message
    : "ارسال پیام انجام نشد. دوباره تلاش کنید.";
}

export function FeedbackWidget() {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const triggerRef = useRef<HTMLButtonElement>(null);

  function closePanel() {
    setOpen(false);
    triggerRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = message.trim();
    if (trimmed.length < 3 || sending) return;

    setSending(true);
    setError("");
    try {
      await submitFeedback({ data: { message: trimmed } });
      setMessage("");
      closePanel();
      toast.success("ممنون از بازخوردتان", {
        description: "ایده شما برای بهتر شدن فولیو ثبت شد.",
      });
    } catch (submitError) {
      setError(messageOf(submitError));
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="fixed bottom-4 right-4 z-40"
      onKeyDown={(event) => {
        if (event.key === "Escape" && open) closePanel();
      }}
    >
      <MotionCollapse open={open} id="feedback-panel">
        <section
          aria-labelledby="feedback-title"
          className="mb-3 w-[min(24rem,calc(100vw-2rem))] rounded-2xl border border-line bg-surface p-4 shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 id="feedback-title" className="font-medium">
                ایده یا نظر داری؟
              </h2>
              <p className="mt-1 text-xs leading-5 text-faint">
                پیشنهادت مستقیم برای مدیر برنامه فرستاده می‌شود.
              </p>
            </div>
            <button
              type="button"
              onClick={closePanel}
              aria-label="بستن فرم بازخورد"
              className="press grid h-8 w-8 shrink-0 place-items-center rounded-lg border border-line text-muted hover:text-fg"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <form
            onSubmit={(event) => void handleSubmit(event)}
            className="mt-3 space-y-2.5"
          >
            <textarea
              className="field h-28 resize-y py-2"
              value={message}
              maxLength={500}
              onChange={(event) => setMessage(event.target.value)}
              placeholder="نظرت را اینجا بنویس…"
              aria-label="ایده یا نظر"
              required
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-faint tabular-nums">
                {message.length}/۵۰۰
              </span>
              <button
                type="submit"
                disabled={sending || message.trim().length < 3}
                className="press inline-flex h-9 items-center gap-1.5 rounded-xl bg-accent px-3 text-xs font-medium text-accent-fg disabled:cursor-not-allowed disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" />
                {sending ? "در حال ارسال…" : "ارسال"}
              </button>
            </div>
            {error ? (
              <p role="alert" className="text-xs text-expense">
                {error}
              </p>
            ) : null}
          </form>
        </section>
      </MotionCollapse>
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls="feedback-panel"
        onClick={() => {
          setOpen((current) => !current);
          setError("");
        }}
        className="press inline-flex h-11 items-center gap-2 rounded-full border border-line bg-raised/95 px-3.5 text-xs font-medium text-fg shadow-lg backdrop-blur-md hover:bg-raised sm:text-sm"
      >
        <MessageSquareText className="h-4 w-4 text-income" />
        ایده یا نظر داری؟
      </button>
    </div>
  );
}
