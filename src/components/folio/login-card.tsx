import { authEnabled } from "@/lib/auth/client";
import { SignInButtons } from "@/lib/auth/gates";
import { BetaBadge } from "@/components/folio/beta-badge";

export function LoginCard() {
  return (
    <section className="w-full max-w-sm rounded-card border border-line bg-surface p-6 shadow-panel">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-faint">فولیو</p>
        <BetaBadge />
      </div>
      <h1 className="mt-1 font-display text-3xl font-semibold">
        ورود به دفتر خانواده
      </h1>
      <p className="mt-2 text-sm leading-6 text-muted">
        برای ورود یا ساخت حساب، با حساب Google خود ادامه دهید.
      </p>
      {authEnabled ? (
        <div className="mt-6">
          <SignInButtons />
        </div>
      ) : (
        <p className="mt-6 text-sm text-muted">ورود غیرفعال است.</p>
      )}
    </section>
  );
}
