import { createFileRoute, Navigate } from "@tanstack/react-router";
import { LoginCard } from "@/components/folio/login-card";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <div className="grid min-h-screen place-items-center text-sm text-muted">در حال بررسی ورود…</div>;
  if (user) return <Navigate to="/" replace />;
  return (
    <main className="grid min-h-screen place-items-center px-4 py-10">
      <LoginCard />
    </main>
  );
}
