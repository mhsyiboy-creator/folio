import { AnimatePresence, m } from "motion/react";
import { HouseholdApp } from "@/components/folio/board";
import { LoginCard } from "@/components/folio/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function FolioScreen() {
  const { user, isPending } = useCurrentUserState();

  return (
    <main className="mx-auto min-h-screen w-full max-w-lg px-4">
      <AnimatePresence mode="wait" initial={false}>
        {isPending ? (
          <m.div key="pending" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="space-y-3 py-6" aria-hidden="true">
            <div className="h-8 w-28 animate-pulse rounded-md bg-surface" />
            <div className="h-40 animate-pulse rounded-card bg-surface" />
            <div className="h-14 animate-pulse rounded-card bg-surface" />
            <div className="h-48 animate-pulse rounded-card bg-surface" />
          </m.div>
        ) : user ? (
          <m.div key="household" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28 }}>
            <HouseholdApp userId={user.id} canVote={!user.isDevFallback} />
          </m.div>
        ) : (
          <m.div key="login" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.28 }} className="grid min-h-screen place-items-center py-10">
            <LoginCard />
          </m.div>
        )}
      </AnimatePresence>
    </main>
  );
}
