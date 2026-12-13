# Authentication, Database, and Connector Boundaries

## Authentication

`src/lib/auth/server.ts` configures the app's own Better Auth service at `/api/auth/*`. `src/routes/api/auth/$.ts` forwards GET and POST to `auth.handler()`. The auth client lives in `src/lib/auth/client.ts`; UI reads current-session state through `use-current-user.ts`.

There are two sign-in transport paths:

1. **Ordinary/deployed page:** Better Auth session cookies are sent to the same app origin. OAuth may use configured native Google credentials or the Grok broker providers, depending on environment/configuration.
2. **Embedded live preview:** third-party iframe cookie partitioning makes the cookie unavailable to the guest frame. `signIn()` opens `/auth/popup` synchronously from the user gesture; Vite's `authPopupPlugin` handles that request before TanStack's SPA fallback. The completion page returns a bearer token to the opener, which stores it in `sessionStorage`. The client attaches it to auth calls and `authMiddleware` forwards it to server functions.

The signed-out `/` screen and `/login` route share `LoginExperience`; the primary route still waits for the current session before choosing between that presentation and the household board. Provider buttons continue through the existing `SignInButtons` and `signIn()` flow, so presentation changes do not alter authentication transport or session behavior.

`authMiddleware` is the server-function identity boundary:

- Its server hook performs same-site/request isolation checks and calls `requireUserId()`.
- Authenticated handlers receive verified `context.userId`; never trust a client-supplied ID for authorization.
- With auth disabled and no `DATABASE_URL`, the server may use the shared `dev-user` identity. If auth is disabled while a real database is configured, `requireUserId()` fails closed instead of exposing rows through that shared identity.
- `signOut()` in `client.ts` must be used instead of the raw client method because preview bearer state must also be cleared.

`src/lib/auth/isolation.server.ts`, `verify.server.ts`, `gate-identity.server.ts`, and `gate-session.server.ts` cover request isolation, session verification, and the platform gate identity path. These are security-sensitive; check all server-function middleware and query predicates when changing auth.

## Database selection and result contract

`src/lib/db.ts` exports `getSql()` with a tagged-template and `.query()` interface:

- Non-empty `DATABASE_URL` selects a pooled `pg` client for Neon/PostgreSQL.
- Without it, PGlite (PostgreSQL WASM) is imported on demand and held on `globalThis`; its in-memory state lasts for the process only.
- Both drivers use the same top-level `migrations/*.sql` schema. The wrapper normalizes `int8` to JS `number`, date to `YYYY-MM-DD`, and interval to text to keep results JSON-safe and close across environments.
- `getSql()` is server-only. Call it from a server function or server-side route, never from client components.

Migrations are applied by two paths using the same ordering helper in `scripts/migration-plan.mjs`:

- PGLite: `db.ts` imports top-level SQL with a non-recursive `import.meta.glob`, serializes concurrent migration passes, and tracks applied basenames in `_migrations`.
- Configured database: `scripts/migrate.mjs` runs during `npm run build`; each pending migration runs in a transaction and is recorded in `_migrations`.
- Both scanners ignore nested folders. In particular, `migrations/auth/0001_auth.sql` is not automatically applied by either scanner. The top-level `migrations/0001_auth.sql` is currently included.

When adding schema, use a new ordered top-level migration and preserve idempotent application semantics. Keep any user-scoped data tied to verified identity and the household boundary; avoid relying on browser-supplied role or household IDs.

### Financial insight relationships and access

Migration `0009_financial_insights.sql` adds the nullable `transactions.expense_owner_member_id` reference, backfills existing expenses to their previous `member_id`, and creates the `recurring_expense_decisions` table. `0010_expense_payer.sql` adds nullable `payer_member_id` without guessing historical payers. The legacy `member_id` relationship is retained; new private beneficiaries and known payers are checked against the signed-in member's household, while a null expense owner explicitly marks a shared expense. Non-parent members may assign a private expense only to themselves and may only record themselves as payer.

Recurring decision rows are household scoped, unique by `(household_id, signature)`, and never use a browser-supplied household or member ID as authority. `saveRecurringExpenseDecision` uses `authMiddleware`, permits a parent/admin, derives the household from `context.userId`, validates the signature against a pattern in that household (or a previous decision in that household), and upserts only within that household. Snapshot reads also filter decisions by the verified household. Other family members can see insights already present in their household board but are not given decision controls.

## Connector integration

`src/lib/app-data/` is platform connector infrastructure for tools such as Google Drive, Calendar, Gmail, Outlook, Teams, or MCP. It is not currently called by an app screen in the route/component tree.

- `client.server.ts` reads the connector token and public host from the inbound server request, resolves staging/production connector endpoints, and makes POST calls to the gate.
- Connector calls must happen inside a server-side `createServerFn({ method: "POST" })`; the implementation rejects non-POST request contexts and checks same-site requests.
- Client-safe types, result classification, and login helpers are re-exported from `app-data/index.ts`. Never import the server-only client into a React component or expose connector tokens to the browser.
- A missing/not-yet-accepted preview token produces a pending result. `use-connector-readiness.ts` probes the app server and listens for the `connector-token-ready` event relayed by `preview-host-bridge.ts`; it does not itself call the gate.
- Tests in `src/lib/app-data/app-data.test.ts` and `readiness-schedule.test.ts` cover this integration surface.

Before adding an app-data feature, verify the intended connector type/tool and call the server-only API from a POST server function; do not infer availability from the presence of the SDK alone.

## Scope notes

- `src/lib/multiplayer/` exports a P2P room implementation, but no application-level callsite was found in the current source tree.
- `feature_teaser_votes` is keyed by auth `user_id`, while teaser settings and active vote count are global to the configured database, not household scoped.
- `members.user_id` has a unique partial index, so one linked auth user maps to at most one household member row at a time.
