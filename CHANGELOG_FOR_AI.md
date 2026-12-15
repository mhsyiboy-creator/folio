# AI Changelog

This log records only changes that can be verified from the current workspace; it does not claim to be a complete application history.

## 2026-12-15

- Pocket-money payments and approvals now synchronize idempotently to recipient-owned income transactions; deleting a payment removes its linked transaction. Added All/Public/Me transaction scopes and tests for public/private/recipient ownership filtering. No schema or migration changes.

## 2026-12-14

- Added a live Tehran clock to the signed-in household header, with Persian-calendar date/time, a one-time TimeAPI synchronization and silent browser-clock fallback, plus blur/fade digit and word transitions.

## 2026-12-13

- Connected the signed-out `/` entry point to the existing responsive `LoginExperience` instead of rendering the standalone `LoginCard` inside the household-width container; `/` and `/login` now share the same login presentation while the signed-in household branch remains unchanged.
- Prioritized the login card on compact screens, tightened the feature-panel proportions, and made carousel pausing track hover and focus independently while retaining reduced-motion support and keyboard-operable selectors.
- Verified the production login page at desktop, tablet, and mobile sizes with no horizontal overflow or browser console errors; confirmed feature selection and carousel pause/resume behavior without changing authentication logic.
- Unified post-login disclosures and inline edit panels on a shared height-collapse animation, and added reduced-motion-aware transitions to transaction/installment sheets. Feedback panels now close with Escape and restore trigger focus; native disclosures retain keyboard and programmatic opening behavior.
- Re-verified opening, closing, rapid toggling, keyboard/programmatic disclosure changes, Escape/focus restoration, and reduced-motion behavior. Typecheck, all 73 tests, production build, and desktop/tablet/mobile browser checks passed with no console errors or horizontal overflow.

## 2026-12-11

- Added Motion with deferred animation features and reduced-motion support for login presentation, dashboard state and amount transitions, checklist changes, and recurring-expense editing.
- Added a shared animated native disclosure for dashboard folds, transaction/installment rows, reviewed approvals, and the notification archive, preserving keyboard and programmatic opening behavior.
- Made login feature selection responsive during rapid changes by animating incoming and outgoing panels together with a shorter transition.
- Replaced the standalone login card with a responsive feature showcase while keeping the existing sign-in flow unchanged.

## 2026-12-10

- Created an initial AI-facing documentation baseline for the existing Folio architecture, household finance domain, authentication/database boundary, and platform workflows.
- Documented verified implementation details and follow-up checks, including household admin bootstrap scope, money-unit naming/display, and browser-local checklist state.
- No application behavior or source files were changed as part of this documentation entry.
