# Finance Domain and Household UI

## Product and route flow

Folio presents a shared household budget in Persian and RTL layout. Routes are declared under `src/routes/`:

- `/` renders `FolioScreen`. After auth state resolves, it renders `HouseholdApp` for a signed-in user or `LoginCard` otherwise.
- `/panel` renders member/household configuration and admin actions through `PanelRoute`.
- `/signup` redirects to `/login`; it is not a separate sign-up screen.

`HouseholdApp` composes the finance board, search, charts, installments, allowances, checklist, notifications, and coming-soon teaser. `PanelRoute` manages members, categories, invite/join behavior, profile and approval actions, household goal/name, and admin feedback.

## Domain model and schema

The principal shared model is `src/lib/budget/model.ts`. `Board` is the view model returned by the server, combining the current household/member with transactions, installments, custom categories, allowances/payments, checklist tasks, goal, and visible approval requests.

Top-level migrations are the schema source of truth:

| Entity | Purpose / relationship |
| --- | --- |
| `households` | Household name, invite code, creator |
| `members` | Household membership, optional linked auth `user_id`, title, role, generation, admin flag |
| `goals` | One savings goal per household |
| `transactions` | Income/expense entries assigned to a household member |
| `installments` | Member-owned recurring payment schedule and visibility |
| `categories` | Household custom income/expense categories and unique hashtag |
| `allowances`, `allowance_payments` | Child monthly allowance configuration and per-month payment |
| `approval_requests` | Member requests and workflow status, optionally directed to a recipient |
| `checklist_tasks` | Household task records assigned to a member and Jalali month |
| `app_feedback` | Household/member-submitted feedback |
| `feature_teaser_settings`, `feature_teaser_votes` | Global teaser count and countdown settings/votes |
| Better Auth `"user"`, `"session"`, `"account"`, `"verification"` | Auth identity/session schema in `0001_auth.sql` |

The migration files `0001_` through `0008_` are sorted and applied by filename. The auth-schema copy under `migrations/auth/` is nested and ignored by both non-recursive migration runners; the top-level `migrations/0001_auth.sql` is what the current runners discover.

## Server boundary and permission rules

All exported operations in `src/lib/budget/server.ts` use `authMiddleware`. That middleware provides verified `context.userId`; server code finds the corresponding `members` row, derives its household, validates foreign entities against that household, and returns a fresh `Board` snapshot.

Server functions group into:

- Board and feedback reads: `loadBoard`, `loadAdminFeedback`.
- Finance: transaction CRUD, installment CRUD/payment, and `setGoal`.
- Household and membership: rename, add/update/remove member, refresh invite, join by invite code.
- Categories and approvals: add/update/delete category, request profile change, review requests.
- Allowance and checklist: configure/pay/request allowance, create/delete checklist task.
- Feedback: `submitFeedback`.

Important role distinctions:

- `role` (`parent`/`member`), `generation` (`parent`/`child`), and `is_admin` are separate attributes; do not treat them as interchangeable.
- `assertParent` permits either a parent role or an admin. Some changes (such as role/generation changes and non-allowance approval review) require `is_admin`.
- Non-parent members are restricted to their own transaction/installment operations. Household and membership IDs are checked server-side.
- Installment visibility is filtered in the board snapshot by `canSeeInstallment`: parent-owned installments are parent-visible; child installments depend on `parents`, `private`, or `public` visibility. `canSeeAllowance` exposes allowance data to parents and the relevant child.
- Checklist assignment rules are centralized in `budget/access.ts`. Parents/admins can manage assignments; members can create tasks for themselves. Server snapshot limits task rows by role.
- `reviewApprovalRequest` applies the approved category/profile/allowance action and then marks the request resolved. There is no explicit encompassing transaction in that handler; preserve/revisit carefully if changing atomicity.

`openHousehold()` lazily creates a household/member when an authenticated user has no member row. It currently checks for any admin globally before deciding whether the new member is the first admin. See the finding in the [project guide](../info_for_ai_agent.md#verified-findings-to-preserve-or-confirm); the intended scope should be confirmed before changing it.

## Money, dates, and calculations

- Database columns use `rials`/`monthly_rials` (`bigint`); form input goes through `parseRials`, which accepts Persian, Arabic, and ASCII digits and requires a positive safe integer.
- UI formatting functions append “Toman” directly to the numeric value. There is no conversion in `formatToman`; confirm the intended persisted unit before introducing one.
- Transaction dates persist as Gregorian SQL `date` values. `budget/jalali.ts` converts dates for the UI, uses the `Asia/Tehran` timezone for “today,” and implements Jalali month lengths and navigation.
- Installment state derives from the Jalali month index and `paidCount`: before/after schedule, paid, due, upcoming, or overdue. `behindCount` and `dueInMonth` build on this state.
- `expenseTotals`, `sumKind`, and `buildSearchDocs` are pure model helpers used by board summaries/charts/search.

## Persistence split and local behavior

- SQL-backed data and permissions are implemented in `budget/server.ts`; interactive components call those server functions and generally replace their board state with the returned snapshot.
- `FatherChecklist` persists task completion/rejection status and legacy custom tasks in household/month-scoped `localStorage`. New custom task definitions are database-backed through `createChecklistTask`/`deleteChecklistTask`.
- `notifications.ts` derives smart notifications from the current `Board` and stores read IDs, activity notices, browser preference, and archive history in browser storage. Browser notification permission is an optional browser capability.
- The main board periodically refreshes server state while visible and derives local activity notices from changes to approval requests/tasks; this is polling, not a P2P subscription.

## Change checklist

When modifying a domain feature, inspect the related schema, validator, access predicate, snapshot projection, and UI callsite together. Keep household predicates on writes and reads, preserve the distinction between request workflow and direct admin changes, and add tests only for new/fixed behavior in the existing test layout.
