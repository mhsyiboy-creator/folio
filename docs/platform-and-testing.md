# Build, Preview, Migrations, and Tests

## Runtime and build

The app is a Vite/TanStack Start application with Vercel/Nitro production output. `vite.config.ts` sets the dev server to `0.0.0.0:8080` and built preview to `127.0.0.1:8081`. The PWA plugin and server middleware provide platform install/manifest/head behavior in both dev and deployed output.

`package.json` scripts:

- `dev`: runs Vite through `scripts/with-app-env.mjs`.
- `build`: runs the wrapped Vite production build, then `db:migrate`.
- `preview`: runs the wrapped Vite preview.
- `preview:restart` / `preview:stop`: invoke `scripts/preview.mjs`, which manages the built-output preview on port 8081.
- `typecheck`, `lint`, `test`, and `check:auth`: type, lint, test, and compare the dev/build auth flag.

`with-app-env.mjs` merges `.grok/app-env.json` `VITE_` string values under explicit process environment values. This keeps local dev/build/preview auth configuration aligned; invoking Vite directly skips that contract. It does not expose non-`VITE_` values from that file.

The repository's `startup.sh` targets `/workspace` and invokes the preview script; `scripts/preview.mjs` relies on Linux `/proc`. These are environment-specific helpers, not portable Windows scripts.

## PWA, head injection, and preview bridge

- `scripts/grok-pwa-plugin.mjs` and `scripts/grok-pwa-shared.mjs` serve the dev/preview install tutorial and manifest and inject platform PWA/share metadata into HTML responses.
- `server/middleware/grok-pwa.ts` is the deployed Nitro equivalent. `vite.config.ts` explicitly enables Nitro's `serverDir: "./server"` for this middleware.
- Shared head logic streams HTML and manages per-app Open Graph card metadata, manifest, and the Grok extension script. The injection layer replaces share-card metadata; app metadata should not compete with it.
- `src/routes/__root.tsx` mounts `PreviewHostBridge`. `src/lib/preview-host-bridge.ts` checks the embedding origin, validates message envelopes/paths, synchronizes navigation, and relays connector-token readiness events. `preview-path-prefix.ts` handles path-based preview hosts.
- The auth popup is a Vite dev middleware in `vite.config.ts`, not a React route. Keep it registered before TanStack's SPA fallback.

These are platform contracts. Review [AGENTS.md](../AGENTS.md) before changing the root shell, preview, auth-popup, or PWA wiring.

## Migrations

`npm run build` calls `db:migrate` after the Vite build. `scripts/migrate.mjs` skips when `DATABASE_URL` is unset; in that mode the PGlite adapter applies the schema when initialized. Both paths use `pendingMigrations()` to select `.sql` files, sort by basename, and skip names recorded in `_migrations`. Discovery is non-recursive.

Avoid edits to already-applied migrations unless there is a deliberate migration strategy. Add a new sequence file under top-level `migrations/`; the nested `migrations/auth/` directory is not scanned by the runners.

`0009_financial_insights.sql` adds the nullable expense-beneficiary relationship, backfills legacy expense attribution without deleting rows, and creates the household-scoped recurring-expense decision table. `0010_expense_payer.sql` adds a nullable payer reference and intentionally leaves historical payers unknown. Both follow the existing ordered, top-level migration mechanism for PGlite and Neon.

## Tests and checks

`npm test` runs Node's built-in test runner for `scripts/**/*.test.mjs` plus selected TypeScript tests under `src/lib/`. Existing focused tests include migration ordering, preview management, app-env merge behavior, PWA injection, auth invariants, sign-out sequencing, notification archive, preview path handling, auth/gate identity, budget access, and connector readiness/calls.

Useful focused checks:

- `npm run typecheck` for the strict TypeScript project.
- `npm test` for current unit/regression suites.
- `npm run check:auth` while the dev server is live.
- `node scripts/browser-smoke.mjs` for desktop/mobile browser checks (the script may create screenshots or other QA output; review its usage before running where preservation constraints apply).
- `npm run preview:restart` only after a fresh successful build when validating production output.

Financial-analysis tests in `src/lib/budget/insights.test.ts` cover Jalali year/month boundaries, empty and missing-history cases, weekly/monthly recurrence, private/shared attribution, report output, and avoiding top-insight transaction double-counting. `src/lib/budget/privacy.test.ts` verifies migration replay and legacy expense backfill. Both are included in `npm test`; run them alone with `node --experimental-strip-types --test src/lib/budget/insights.test.ts src/lib/budget/privacy.test.ts`.

The feature reuses the authenticated household board and existing server-function boundary; it adds no AI API, third-party service, or dependency. Installment schedules currently retain a paid count but no dated payment events, so the monthly analysis does not report installments as paid during a particular month.

`npm run format` uses Prettier in write mode; do not run it as a read-only check.
