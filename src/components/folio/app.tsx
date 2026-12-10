import { HouseholdApp } from "@/components/folio/board";
import { LoginCard } from "@/components/folio/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export function FolioScreen() {
  const { user, isPending } = useCurrentUserState();

  return (
    <main className="mx-auto min-h-screen w-full max-w-lg px-4">
      {isPending ? (
        <div className="space-y-3 py-6" aria-hidden="true">
          <div className="h-8 w-28 animate-pulse rounded-md bg-surface" />
          <div className="h-40 animate-pulse rounded-card bg-surface" />
          <div className="h-14 animate-pulse rounded-card bg-surface" />
          <div className="h-48 animate-pulse rounded-card bg-surface" />
        </div>
      ) : user ? (
        <HouseholdApp userId={user.id} canVote={!user.isDevFallback} />
      ) : (
        <div className="grid min-h-screen place-items-center py-10">
          <LoginCard />
        </div>
      )}
    </main>
  );
}
