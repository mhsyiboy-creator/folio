/**
 * Client-readable marker for gate-materialized sessions ("Sign in with Grok"
 * zero-click sessions minted by `gate-session.server.ts`). Signing out of a
 * gate session is a no-op — the next request re-materializes it from
 * `x-grok-identity` — so `UserButton` uses this to hide its sign-out control.
 * Uses `__Host-` on HTTPS; local HTTP uses a compatible unprefixed cookie.
 * Client-safe: no server imports.
 */
export const GATE_SESSION_MARKER_COOKIE = "__Host-grok_gate_session";
export const LOCAL_GATE_SESSION_MARKER_COOKIE = "grok_gate_session";

export function gateSessionMarkerCookieName(secure: boolean): string {
  return secure
    ? GATE_SESSION_MARKER_COOKIE
    : LOCAL_GATE_SESSION_MARKER_COOKIE;
}

export function hasGateSessionMarker(): boolean {
  if (typeof document === "undefined") return false;
  const cookieNames = [
    GATE_SESSION_MARKER_COOKIE,
    LOCAL_GATE_SESSION_MARKER_COOKIE,
  ];
  return document.cookie.split(";").some((pair) => {
    const cookie = pair.trim();
    return cookieNames.some((name) => cookie.startsWith(`${name}=`));
  });
}
