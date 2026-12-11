import { createFileRoute, Navigate } from "@tanstack/react-router";
import { m } from "motion/react";
import { LoginExperience } from "@/components/folio/login-experience";
import { useCurrentUserState } from "@/lib/auth/use-current-user";

export const Route = createFileRoute("/login")({ component: LoginPage });

function LoginPage() {
  const { user, isPending } = useCurrentUserState();
  if (isPending) return <m.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="grid min-h-screen place-items-center text-sm text-muted">در حال بررسی ورود…</m.div>;
  if (user) return <Navigate to="/" replace />;
  return <LoginExperience />;
}
