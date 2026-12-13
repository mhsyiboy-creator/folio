# Folio: AI Agent Project Guide

Folio is a Persian, right-to-left household finance and planning web app. Its main experience combines a shared household ledger with installment tracking, member allowances, approvals, a monthly checklist, and notifications. This guide reflects the implementation present in the repository; it does not imply that every optional platform integration is active.

## Architecture at a glance

```text
TanStack file routes
  ├─ /                  → FolioScreen → LoginExperience (signed out) | HouseholdApp (signed in)
  ├─ /panel             → PanelRoute (member, household, category, approval settings)
  ├─ /login             → shared LoginExperience; signed-in users return to /
  ├─ /signup            → redirects to /login
  └─ /api/auth/$        → Better Auth handlers

React UI → authenticated TanStack server functions → shared SQL interface
                                                    ├─ Neon when DATABASE_URL is set
                                                    └─ in-memory PGlite otherwise

migrations/*.sql → same application schema in both database modes
```

Server functions derive identity from verified session context and scope household operations through the signed-in member's `household_id`. The UI/domain boundary is chiefly `src/lib/budget/model.ts` and `src/lib/budget/access.ts`; SQL-backed operations are in `src/lib/budget/server.ts`.

## Technologies and conventions

- React 19, TypeScript (strict), TanStack Start/Router, Tailwind CSS v4, Vite, and Motion.
- Motion uses `LazyMotion` with asynchronously loaded DOM animation features; the root `MotionConfig` respects the viewer's reduced-motion preference. `src/components/ui/motion-details.tsx` provides keyboard- and programmatically operable native disclosures plus a shared, reduced-motion-aware height-collapse primitive for inline panels.
- Better Auth provides session handling and OAuth; `pg` connects to Neon, while PGlite provides a process-local preview fallback.
- PostgreSQL schema changes are ordered SQL files in the top-level `migrations/` directory. Do not edit generated route-tree output by hand.
- The document shell sets `lang="fa"` and `dir="rtl"` and loads Vazirmatn. User-facing amounts and dates are formatted for Persian users; see [finance domain](docs/finance-domain.md).
- Keep server-only modules behind server-function handlers. Do not send a client-supplied user ID as authority; use the verified `context.userId`.
- Follow [AGENTS.md](AGENTS.md) for workspace-specific constraints. In particular, keep preview/auth/PWA wiring intact when changing routes or build configuration.

## Repository map

| Area | Purpose |
| --- | --- |
| `src/routes/` | File routes, root document shell, login, household panel, and auth API route |
| `src/components/folio/` | Main household board and finance, monthly insights, allowance, checklist, notification, feedback, and panel UI |
| `src/components/ui/` | Reusable UI primitives, including animated native disclosures |
| `src/lib/budget/` | Finance types, Jalali date and amount helpers, pure financial analysis, access rules, and server operations |
| `src/lib/auth/` | Better Auth client/server, verified identity middleware, preview OAuth, and gate identity |
| `src/lib/app-data/` | Server-side Grok connector calls and connector readiness/error helpers |
| `src/lib/db.ts` | Shared Neon/PGlite SQL adapter and PGlite migration bootstrap |
| `src/lib/notifications.ts`, `notification-archive.ts` | Derived finance notifications and browser-local notification/archive state |
| `src/lib/preview-host-bridge.ts`, `preview-path-prefix.ts` | Embedded preview messaging and path-prefixed preview routing |
| `src/lib/multiplayer/` | P2P/WebRTC room exports; no active application call site was found in the current `src/` tree |
| `migrations/` | Ordered application and auth schema migrations; the nested `migrations/auth/` folder is not scanned by the current migration runners |
| `scripts/` | Migration, app-env, preview, PWA, browser-smoke, and invariant tooling with focused Node tests |
| `server/middleware/` | Deployed Nitro middleware for PWA/install-page and head-tag behavior |
| `public/` | Static branding and platform install assets |
| `screenshots/`, `attachments/` | QA captures and supplied design asset; not part of server-side application flow |

Generated/dependency output such as `node_modules/`, `.tanstack/`, `.vercel/`, and `.nitro/` is not a source-of-truth location for app behavior.

## Important relationships

1. `/` resolves the current auth state, then renders the shared `LoginExperience` or `HouseholdApp`. `/login` renders the same experience for signed-out visitors. The board obtains a server-built `Board` snapshot from `loadBoard`; mutations return a refreshed snapshot.
2. `budget/server.ts` is the authorization and persistence boundary for household data. Its validators, role checks, visibility rules, and household predicates matter as much as the database constraints.
3. `budget/model.ts` supplies shared types and pure finance/Jalali/search calculations. `budget/access.ts` contains checklist and allowance request predicates used by server and UI code.
4. `db.ts` normalizes driver results so preview PGlite and deployed Neon return JSON-safe data with compatible date/number shapes.
5. Authentication uses cookies on ordinary/deployed requests. In the embedded preview, popup sign-in transfers a bearer token into session storage; middleware forwards it to server functions.
6. The Grok preview bridge and PWA middleware are platform integration points, not app features. Preserve their root-shell and Vite/Nitro wiring.

## Development and verification commands

The scripts are declared in [package.json](package.json):

| Command | Purpose |
| --- | --- |
| `npm run dev` | Start Vite through `scripts/with-app-env.mjs` on `0.0.0.0:8080` |
| `npm run build` | Build, then run `db:migrate` against `DATABASE_URL` when configured |
| `npm run typecheck` | TypeScript no-emit check |
| `npm test` | Node tests for scripts plus selected TypeScript unit tests |
| `npm run lint` | ESLint |
| `npm run check:auth` | Compare the dev server's auth flag with the next build's resolved flag |
| `npm run preview:restart` / `npm run preview:stop` | Manage the built-output preview on `127.0.0.1:8081` |

`npm run dev`, `build`, and `preview` use `scripts/with-app-env.mjs`; bypassing it can make the auth UI differ between dev and build. The checked-in `startup.sh` targets `/workspace`, stops the built preview, then starts `npm run dev`. `scripts/preview.mjs` relies on Linux `/proc`; these are environment-specific helpers, not portable Windows launchers.

## Focused documentation

- [Finance domain, permissions, and persistence](docs/finance-domain.md)
- [Authentication, database, and connector boundaries](docs/auth-and-data.md)
- [Build, migration, preview, and test workflows](docs/platform-and-testing.md)
- [AI changelog](CHANGELOG_FOR_AI.md)
- [Documentation progress and open questions](DOCUMENTATION_PROGRESS.md)

## Verified findings to preserve or confirm

- `openHousehold()` checks for an admin across the entire `members` table, not within the household being created. The first bootstrap can therefore affect whether later households receive an admin. Confirm the intended product rule before changing this behavior.
- Database fields and types use names such as `rials`/`monthly_rials`, while UI labels and formatters say Toman and format the stored number directly. Confirm the intended unit convention before introducing conversions or integrations.
- Checklist task records are stored in the database, but task completion/rejection status and older custom checklist entries are stored in browser `localStorage`.
- The app-data connector SDK and P2P module exist, but no current user-facing connector or P2P workflow was found in the route/component call graph.
- The AI changelog records only workspace-verifiable changes and is not a complete application history; see [CHANGELOG_FOR_AI.md](CHANGELOG_FOR_AI.md).
