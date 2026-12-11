import { authEnabled } from "@/lib/auth/client";
import { SignInButtons } from "@/lib/auth/gates";
import { BetaBadge } from "@/components/folio/beta-badge";
import { m } from "motion/react";

const cardVariants = {
  hidden: {},
  visible: { transition: { staggerChildren: 0.075, delayChildren: 0.08 } },
};

const itemVariants = {
  hidden: { opacity: 0, y: 8 },
  visible: { opacity: 1, y: 0, transition: { duration: 0.32 } },
};

export function LoginCard() {
  return (
    <m.section
      initial="hidden"
      animate="visible"
      variants={cardVariants}
      className="w-full rounded-card border border-line bg-surface p-6 shadow-panel"
    >
      <m.div variants={itemVariants} className="flex flex-wrap items-center gap-2">
        <p className="text-sm text-faint">فولیو</p>
        <BetaBadge />
      </m.div>
      <m.h1 variants={itemVariants} className="mt-1 font-display text-3xl font-semibold">
        ورود به دفتر خانواده
      </m.h1>
      <m.p variants={itemVariants} className="mt-2 text-sm leading-6 text-muted">
        برای ورود یا ساخت حساب، با حساب Google خود ادامه دهید.
      </m.p>
      {authEnabled ? (
        <m.div variants={itemVariants} className="mt-6">
          <SignInButtons />
        </m.div>
      ) : (
        <m.p variants={itemVariants} className="mt-6 text-sm text-muted">ورود غیرفعال است.</m.p>
      )}
    </m.section>
  );
}
