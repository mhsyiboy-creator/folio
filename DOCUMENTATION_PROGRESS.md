# Documentation Progress

## Completed

- Inventoried root files and the `src/`, `migrations/`, `scripts/`, `server/`, `public/`, `screenshots/`, and `attachments/` areas. Excluded dependencies and generated build output from deep analysis.
- Traced route/UI composition, the budget server-function boundary, household schema/migration flow, auth modes, database adapters, connector readiness, preview bridge, PWA middleware, and test/build commands.
- Created the central AI guide and focused finance, auth/data, and platform workflow documentation.
- Initialized the AI changelog with only current-workspace-verifiable information.

## Follow-up questions / findings

- Confirm whether admin bootstrap is intentionally global: `openHousehold()` checks any `is_admin` row globally before assigning admin to a new household creator.
- Confirm whether monetary values are intended to be stored as rials or tomans: schema and types name `rials`, while input/display paths label the unconverted values as tomans.
- Confirm whether connector SDK and P2P support are planned features: they are present but no active user-facing callsites were found in the current route/component tree.

## Remaining

- No application source changes were requested or made. Revisit this checkpoint when architecture, schema, auth, or platform behavior changes.
- Fine-grained descriptions of individual low-complexity presentation components are intentionally omitted; use the repository map and relevant component source as needed.
