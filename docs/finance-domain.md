# Finance Domain and Household UI

## Product and route flow

Folio presents a shared household budget in Persian and RTL layout. Routes are declared under `src/routes/`:

- `/` renders `FolioScreen`. After auth state resolves, it renders `HouseholdApp` for a signed-in user or the shared `LoginExperience` otherwise. `/login` uses the same signed-out presentation.
- `/panel` renders member/household configuration and admin actions through `PanelRoute`.
- `/signup` redirects to `/login`; it is not a separate sign-up screen.

`HouseholdApp` composes the finance board, search, charts, monthly expense insights, installments, allowances, checklist, notifications, and coming-soon teaser. `PanelRoute` manages members, categories, invite/join behavior, profile and approval actions, household goal/name, and admin feedback. The household header includes a live Tehran clock with Persian-calendar date and time; it synchronizes once with TimeAPI when available, then ticks locally, falling back silently to the browser clock.

## Domain model and schema

The principal shared model is `src/lib/budget/model.ts`. `Board` is the view model returned by the server, combining the current household/member with transactions, installments, custom categories, allowances/payments, checklist tasks, goal, and visible approval requests.

Top-level migrations are the schema source of truth:

| Entity | Purpose / relationship |
| --- | --- |
| `households` | Household name, invite code, creator |
| `members` | Household membership, optional linked auth `user_id`, title, role, generation, admin flag |
| `goals` | One savings goal per household |
| `transactions` | Income/expense entries; `member_id` preserves the legacy associated member/income recipient, `payer_member_id` records a known expense payer, and `expense_owner_member_id` identifies a private beneficiary or is null for shared expenses |
| `installments` | Member-owned recurring payment schedule and visibility |
| `recurring_expense_decisions` | Household-scoped parent/admin confirmation or dismissal and edited estimate for a detected expense pattern |
| `categories` | Household custom income/expense categories and unique hashtag |
| `allowances`, `allowance_payments` | Child monthly allowance configuration and per-month payment |
| `approval_requests` | Member requests and workflow status, optionally directed to a recipient |
| `checklist_tasks` | Household task records assigned to a member and Jalali month |
| `app_feedback` | Household/member-submitted feedback |
| `feature_teaser_settings`, `feature_teaser_votes` | Global teaser count and countdown settings/votes |
| Better Auth `"user"`, `"session"`, `"account"`, `"verification"` | Auth identity/session schema in `0001_auth.sql` |

The migration files `0001_` through `0010_` are sorted and applied by filename. The auth-schema copy under `migrations/auth/` is nested and ignored by both non-recursive migration runners; the top-level `migrations/0001_auth.sql` is what the current runners discover.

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

## PocketPay ledger sync and transaction scopes

- Recording or approving a monthly pocket-money payment also upserts a linked income row in `transactions`, assigned to the recipient (`member_id` and private owner) so it appears in the recipient's “مدیریت مالی من” totals. The deterministic `pocketpay:<allowanceId>:<jalaliYear>:<jalaliMonth>` transaction ID keeps updates idempotent; deleting the payment removes its linked row. This uses the existing schema only.
- The transaction panel has All, Public, and Me scopes in addition to member filters. Public contains household-shared expenses (`expense_owner_member_id` null) and also surfaces installments with `public` visibility in a distinct subsection; All includes those same public installments. Me includes personal expenses by beneficiary and incomes by recipient. “All” retains every transaction. For a transaction associated with a member, the legacy member filter remains available.

## Money, dates, and calculations

- Database columns use `rials`/`monthly_rials` (`bigint`); form input goes through `parseRials`, which accepts Persian, Arabic, and ASCII digits and requires a positive safe integer.
- UI formatting functions append “Toman” directly to the numeric value. There is no conversion in `formatToman`; confirm the intended persisted unit before introducing one.
- Transaction dates persist as Gregorian SQL `date` values. `budget/jalali.ts` converts dates for the UI, uses the `Asia/Tehran` timezone for “today,” and implements Jalali month lengths and navigation.
- Installment state derives from the Jalali month index and `paidCount`: before/after schedule, paid, due, upcoming, or overdue. `behindCount` and `dueInMonth` build on this state.
- `expenseTotals`, `sumKind`, and `buildSearchDocs` are pure model helpers used by board summaries/charts/search.
- `src/lib/budget/insights.ts` contains pure month-comparison, attribution, recurring-pattern, report, and ranked-insight calculations. Expense month boundaries use `inJalaliMonth` and previous-month navigation uses `shiftJalaliMonth`; comparisons therefore follow Jalali month/year changes rather than Gregorian month labels.
- Monthly comparison sums expense transactions only. A previous-month baseline is available only when at least one expense was recorded then. Percentage change is `(current - previous) / previous`; it is left undefined when the previous total is zero, rather than inventing an infinite percentage. New categories still show their actual current and prior totals.
- Expense attribution is independent of payment: `expense_owner_member_id` names one private beneficiary or is null for a family-shared expense; `payer_member_id` records a known payer. The original `member_id` relationship is retained for compatibility and remains the income recipient. Migration `0009_financial_insights.sql` backfills existing expenses to their prior member attribution so existing totals are preserved. `0010_expense_payer.sql` adds the payer reference without guessing who paid for historical entries; older payers remain unknown until edited. Private-member percentages are shares of private expenses only. Shared expenses are reported separately and never split among members.
- Recurrence detection is a suggestion, not a transaction generator. It groups expense entries with a non-empty normalized description, category, and beneficiary, requires at least three distinct occurrence dates, checks weekly (6–8 day) or monthly (26–35 day) intervals, and requires amounts within 30% of the median. Median occurrence amount is the estimate. A parent/admin decision is saved separately as confirmed or dismissed, and can edit title, frequency, and estimate. Only confirmed patterns appear as confirmed in reports/top insights; dismissing or confirming never creates an expense or obligation.
- The Persian monthly report is deterministic and uses only ledger totals, available month-on-month category changes, confirmed-pattern estimates, and recorded private/shared attribution. The homepage ranks at most three groups by actual current-month spending with a positive-change boost; confirmed recurring transactions are removed from category groups before ranking so a payment is not counted twice. Installment schedules currently retain only a paid count, not payment dates or events, so the insights do not claim a scheduled installment was actually paid in a given month.

## Persistence split and local behavior

- SQL-backed data and permissions are implemented in `budget/server.ts`; interactive components call those server functions and generally replace their board state with the returned snapshot.
- `FatherChecklist` persists task completion/rejection status and legacy custom tasks in household/month-scoped `localStorage`. New custom task definitions are database-backed through `createChecklistTask`/`deleteChecklistTask`.
- `notifications.ts` derives smart notifications from the current `Board` and stores read IDs, activity notices, browser preference, and archive history in browser storage. Browser notification permission is an optional browser capability.
- The main board periodically refreshes server state while visible and derives local activity notices from changes to approval requests/tasks; this is polling, not a P2P subscription.

## Change checklist

When modifying a domain feature, inspect the related schema, validator, access predicate, snapshot projection, and UI callsite together. Keep household predicates on writes and reads, preserve the distinction between request workflow and direct admin changes, and add tests only for new/fixed behavior in the existing test layout.
