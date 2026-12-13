import { AnimatePresence, m } from "motion/react";
import { HouseholdApp } from "@/components/folio/board";
import { LoginExperience } from "@/components/folio/login-experience";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function FolioScreen() {
  const { user, isPending } = useCurrentUserState();

  return (
    <AnimatePresence mode="wait" initial={false}>
      {isPending ? (
        <m.main
          key="pending"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="mx-auto min-h-screen w-full max-w-lg space-y-3 px-4 py-6"
          aria-hidden="true"
        >
          <div className="h-8 w-28 animate-pulse rounded-md bg-surface" />
          <div className="h-40 rounded-card bg-surface" />
          <div className="h-14 rounded-card bg-surface" />
          <div className="h-48 rounded-card bg-surface" />
        </m.main>
      ) : user ? (
        <m.main
          key="household"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.28 }}
          className="mx-auto min-h-screen w-full max-w-lg px-4"
        >
          <HouseholdApp userId={user.id} canVote={!user.isDevFallback} />
        </m.main>
      ) : (
        <m.div
          key="login"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -6 }}
          transition={{ duration: 0.28 }}
          className="min-h-screen"
        >
          <LoginExperience />
        </m.div>
      )}
    </AnimatePresence>
  );
}
