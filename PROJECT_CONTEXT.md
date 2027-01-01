# Project Context — Monthly Transaction Report Analysis

Comprehensive reference for anyone (human or AI agent) picking up this project. Read this to
get the full picture: what the app does, how it's structured, the data model, the decisions
made, and the conventions to follow. For a terse always-loaded summary see [`CLAUDE.md`](CLAUDE.md);
for user-facing setup see [`README.md`](README.md).

> Keep this updated as the project evolves — especially §11 (decisions) and §12 (outstanding work).

---

## 1. What this is & why

A **personal monthly financial report** web app. The owner uploads a bank statement (CSV); the
app parses it, categorises each transaction, and produces a monthly `ReportAnalysis`
(income / expenses / savings + a per-category breakdown). The dashboard then visualises that
data and adds budgeting, trend analysis, transaction re-categorisation, PDF export, and a
monthly email.

- **Audience:** primarily the owner (real financial data). Now multi-user via login, with a
  **public demo account** so the app can be shown to others without exposing real data.
- **Currency context:** ZAR (South Africa).
- **Not Next.js.** It's a React SPA + a separate Express API. `next()` in the code is Express
  middleware, unrelated to the framework.

### Feature set

- CSV transaction history upload (FNB or Standard Bank) → parse → auto-categorise → persist as a
  monthly report.
- Dashboard: monthly overview (income/expenses/savings/closing balance) + per-category breakdown
  (charts) + the account balance on each day of the pay cycle.
- **Budgets:** per-category monthly targets vs actuals.
- **Trend analysis:** metrics across recent months.
- **Transactions tab:** list a month's transactions grouped by category; search, filter, re-categorise and bulk-save.
- **PDF reports:** server-rendered PDF of a monthly report (pdfkit + SVG charts) that compares the
  month with up to 6 earlier reports: headlines, KPIs against the average, account balance, top
  categories, biggest changes with the payments behind them, budget, recurring payments and income
  sources. The PDF is the whole report; the email body only says it is attached.
- **Report emails:** a user can email themselves any month's report from the Report Overview tab,
  and can opt in to a monthly email of last month's report at the beginning or end of each month
  (two EventBridge rules).
- **Report logging:** every emailed report is recorded in `report_log` with who it was for and
  whether the button or the schedule sent it. The PDF itself is not stored.
- **Auth:** username/password (JWT), per-user data isolation, seeded demo account.

---

## 2. Architecture

Monorepo (npm workspaces) at repo root. Three packages, deployed independently:

| Package             | Stack                             | Role                                                 | Deploys to                                                           |
| ------------------- | --------------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------- |
| `packages/backend`  | Express 5 + TypeORM + Postgres    | REST API                                             | AWS Lambda + API Gateway (HTTP API), `eu-central-1`                  |
| `packages/frontend` | React 19 + Vite                   | Dashboard SPA (static)                               | Cloudflare Pages, builds on push to `main`, base `/`                 |
| `packages/shared`   | TypeScript library (dual CJS+ESM) | shared types, `apiClient`, parsing/analysis services | consumed by both                                                     |

- **DB:** Neon (serverless Postgres). `DATABASE_URL` in root `.env`. TypeORM `synchronize: false`.
- **Backend prod URL:** `https://daye2vswt6.execute-api.eu-central-1.amazonaws.com/prod`
- **Lambda:** entry `packages/backend/src/lambda.ts` via `@vendia/serverless-express`; the whole
  Express app runs inside one function. Local entry: `packages/backend/src/server.ts`.
- **Route mounting is doubled** — under `/api/v1` (local) **and** `/:stage/api/v1` (API Gateway
  serves under a stage path like `/prod/...`). Always update both mounts.

### Request flow (typical data call)

```
React component → apiClient (shared) → axios interceptor attaches Bearer token
  → API Gateway (HTTP API, handles CORS preflight) → Lambda (Express)
  → authenticate middleware (verify JWT → req.userId)
  → route → service → repository (TypeORM) → Postgres
```

---

## 3. Tech stack

- **Backend:** Node.js, TypeScript, Express 5, TypeORM, PostgreSQL (Neon),
  `@vendia/serverless-express`, `jsonwebtoken` + `bcryptjs` (auth), `pdfkit` + `svg-to-pdfkit`
  (PDF), `nodemailer` + `@aws-sdk/client-sesv2` (email via Amazon SES), `multer` (uploads).
- **Frontend:** React 19, TypeScript, Vite, Recharts. Atomic-design component structure.
- **Shared:** TypeScript library with a **dual CJS+ESM build** (two tsconfigs).
- **Tooling:** Jest + Supertest (tests), ESLint, esbuild + archiver (Lambda bundling).

---

## 4. Directory structure

```
packages/backend/src/
  lambda.ts                     # Lambda handler
  server.ts                     # local server
  app.ts                        # Express assembly: CORS, routers, middleware order
  routes/                       # authRoutes, dashboardRoutes, budgetRoutes, reportRoutes
  services/                     # AuthService, DashboardService, BudgetService,
                                #   ReportEmailService, ScheduledReportService, EmailService,
                                #   PdfReportBuilder, ChartBuilder
  repositories/                 # dashboardRepository, budgetRepository, reportRepository (TypeORM access)
  middleware/authenticate.ts    # JWT gate → sets req.userId
  entities/                     # Users, ReportAnalysis, Transaction, Budget, BudgetCategory,
                                #   ReportLog, ReportConfig
  types/express.d.ts            # augments Express Request with userId
  database/
    dataSource.ts               # TypeORM config (synchronize:false, reads root .env)
    migrations/                 # manual SQL: 001_create_report_log, 002_add_user_password,
                                #   003_add_pay_day, 004_create_reference_tables,
                                #   005_standard_bank_fee_patterns, 006_add_account_deletion,
                                #   007_create_report_config, 008_add_report_log_user_and_source,
                                #   009_remove_report_pdfs
    seeds/demo_data.sql         # demo account (user_id=2) data

packages/frontend/src/
  App.tsx                       # auth gate: LoginPage vs Dashboard
  components/                   # atomic design:
    atoms/                      #   GlassPanel, Tabs, ProgressBar
    molecules/                  #   MetricCards, fileUpload, budgetCategoryRow, ...
    organisms/                  #   budgetTab, transactionsTab, trendAnalysisTab, topCategories,
                                #     monthlyOverview, categorySummary, budgetTable
    pages/                      #   dashboard, login
  styles/tab-shared.css         # shared tab UI classes (reused across tabs)
  theme/theme.ts                # design tokens (colors → CSS vars)

packages/shared/src/
  models/                       # interfaces: IReportAnalysis, ITransaction, IBudget, ...
  services/                     # apiClient, dataAnalysisService, statementExtractionService
    statementParsers/           #   one parser per bank + the Bank -> parser registry
  utils/                        # format, dateUtils, TransactionInfoHandler
  insights/                     # transactionAnalysis: single-month calculations shared by the
                                #   dashboard and the report (top categories, income sources,
                                #   drawdown, payee matching, spending-category rule);
                                #   reportMonthlyInsights: report-only comparison with earlier months
  data/                         # CategoryDefinition type + budget/display helpers
  index.ts                      # public exports
```

---

## 5. Data model (Postgres)

| Table              | Key columns                                                                                                                                   | Notes                                                                                          |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `users`            | `user_id` (PK, IDENTITY), `first_name`, `last_name`, `email`, `password_hash`, `is_active`, `deletion_requested_at`, `email_verified_at`, `created_at` | `password_hash` nullable (added in migration 002); `user_id` is `GENERATED ALWAYS AS IDENTITY`; deletion columns added in migration 006; `email_verified_at` (null = unconfirmed) and `created_at` added in migration 018 |
| `email_verifications` | `id` (PK), `user_id` (FK, cascade), `token_hash`, `email`, `created_at`, `expires_at`, `used_at`                                          | one row per confirmation link; `email` is the address being confirmed (the account's own, or a requested new one). Only the SHA-256 of the token is stored |
| `reportanalysis`   | `id` (PK), `user_id` (FK), `report_date`, `total_income`, `total_expenses`, `total_savings`, `opening_balance`, `closing_balance` (both nullable), `budget_id` (FK, nullable)                       | one report per user per month                                                                  |
| `transaction`      | `id` (PK), `report_analysis_id` (FK), `user_id` (FK), `date`, `description`, `amount`, `category`, `merchant`, `type`, `balance_change`, `balance_after` (both nullable)                         | `type` ∈ Income/Expense/Savings                                                                |
| `budget`           | `budget_id` (PK), `user_id` (FK), `budget_month`, `notes`, `created_at`, `updated_at`                                                         | `budget_month` = first of month                                                                |
| `budget_category`  | `category_id` (PK), `budget_id` (FK), `category_name`, `amount`                                                                               | per-category targets                                                                           |
| `report_log`       | `id` (PK), `user_id` (FK), `report_analysis_id` (FK, nullable), `source`, `generated_at`, `email_sent`, `email_sent_at`                      | one row per emailed report; no PDF is stored. `source` is a `ReportSource`: 1 = Manual, 2 = Scheduled |
| `report_config`    | `user_id` (PK, FK), `auto_send`, `send_period`                                                                                                | monthly email opt-in, added in migration 007; no row = off. `send_period` is a `ReportSendPeriod`: 1 = StartOfMonth, 2 = EndOfMonth |
| `category`         | `name` (PK), `display_name`, `sort_order`                                                                                                     | the app vocabulary; `sort_order` drives the dropdown and default budget rows                   |
| `merchant`         | `name` (PK), `default_category` (FK → `category`, nullable)                                                                                   | global classification defaults; null means the merchant does not determine the category        |
| `merchant_pattern` | `pattern` (PK), `merchant_name` (FK → `merchant`)                                                                                             | substring rules; `TransactionInfoHandler` sorts them longest-first                             |

Relationships: a user has many reports / transactions / budgets; a report has many transactions
and optionally one budget; a budget has many budget_categories.

---

## 6. Authentication model

- **Login:** `POST /api/v1/Login` → `AuthService.login` looks up the user by email, verifies the
  password with `bcrypt.compare`, and signs a **JWT** `{ userId }` (7-day expiry) using
  `JWT_SECRET`. Returns `{ token, user }`. Same opaque error for unknown email vs wrong password.
- **Storage (frontend):** token kept in memory **and** `localStorage` (survives reload). An axios
  **request interceptor** attaches `Authorization: Bearer <token>` to every call.
- **Verification (backend):** `authenticate` middleware runs `jwt.verify`, then reads the user's
  `is_active`, `password_changed_at` and `email_verified_at`, and sets `req.userId` (and
  `req.emailVerified`), else `401`. A token whose `iat` is
  earlier than `password_changed_at` (in whole seconds) is rejected, which is how a password reset
  signs out every other session.
- **Scoping:** `req.userId` is threaded route → service → repository; every query is scoped to it.
  Identity is **server-authoritative** — never trust a client-supplied userId (e.g. `SaveBudget`
  overwrites `budget.user_id = req.userId`; `updateTransactionCategories` filters by `user_id`).
- **Logout / 401:** `apiClient` clears the token and dispatches a `window` `CustomEvent('auth:logout')`;
  `App.tsx` listens and returns to the login screen.
- **JWT is signed, not encrypted** — the payload (`{ userId }`) is readable by anyone; the signature
  (HMAC with `JWT_SECRET`) makes it tamper-proof. `JWT_SECRET` is server-only.

### Accounts

| user_id | Login                                                                 | Data                                                     |
| ------- | --------------------------------------------------------------------- | -------------------------------------------------------- |
| 1       | owner's email + password (set manually via bcrypt hash)               | real financial data                                      |
| 2       | `admin` / `admin`                                                     | SQL-seeded fake data (Jan–May 2026), via `demo_data.sql` |
| 3+      | self-registered via "Create an account"; the user sets their own password | their own uploads                                    |

### Registration

Open and two-step; the address is confirmed afterwards (Email verification below). "Create an
account" on the login screen opens
`RegisterPage`:

1. **Details**: first name, surname, email. **Next** validates the email against `EMAIL_PATTERN`
   and calls `POST /CheckEmail`; a taken email shows an inline alert with "Sign in instead" and
   stays on the step.
2. **Password**: password + confirm with a live checklist from `passwordProblems` (8+ characters,
   a lowercase letter, an uppercase letter, a number). The 72-byte cap (bcrypt ignores the rest)
   is still enforced but only appears, as "A shorter password", once broken. **Create account** calls `POST /Register`, which returns a token and emails a
   confirmation link, so the user lands signed in on the "Confirm your email" screen.

Emails are normalised (trim + lowercase, `normaliseEmail`) on register, login and reactivation.
`idx_users_email` is the real uniqueness guard: a racing duplicate insert fails with `23505`,
which `/Register` maps to `409`, and the page goes back to step 1 with the alert. A taken email on
either route counts as a failed attempt in the per-IP `rate_limit` table shared with `/Login`.
`accountRules.ts` in `shared` holds `PASSWORD_RULES`, `EMAIL_PATTERN`, the field length limits and
the taken-email message, so the page and the route apply the same rules. The checklist renders
`PASSWORD_RULES` directly. Migration 016 adds `CHECK (email = LOWER(TRIM(email)))`, so a manual
insert with capitals fails loudly instead of creating an account nobody can sign in to.

### Password reset

"Forgot password?" on the login screen opens `ForgotPasswordPage`, which calls
`POST /ForgotPassword` and always shows the same message, whether or not the email has an account.
For a real account (not the demo, and not one that requested a link in the last 5 minutes)
`PasswordResetService` stores the SHA-256 of a 32-byte random token in `password_resets` with a
1-hour expiry, and emails `${APP_URL}?reset=<token>`. Only once the email has gone are the user's
older links expired, so a failed send leaves the previous link working; the failure is logged by
SES error name only and never changes the response. Deactivated accounts can reset too, because
reactivation needs the password; login then shows the reactivation screen.

`App.tsx` reads `?reset=` before the auth branch, strips it from the URL and shows
`ResetPasswordPage`. That page calls `/ValidatePasswordReset` (a pure read, so link previews and
StrictMode cannot use the link up), then `/ResetPassword`, which claims the link and sets the new
hash and `users.password_changed_at` in one statement. The link is checked before the password is
hashed, and `password_changed_at` is stamped with the server's clock, the same one that sets `iat`. The page clears the local token and returns
to `LoginPage` with a "Password updated" notice. Every other session fails its next request in
`authenticate`. Migration 017 adds the table and the column; `password_resets` is `ON DELETE
CASCADE`, so the account purge needs no extra step. The same statement also stamps
`email_verified_at` (the link reached the account's address) and expires the user's outstanding
email confirmation links, so the real owner of a squatted address can reclaim the account and
whoever held it cannot then move it to an address of theirs.

### Email verification

Every account confirms its address, once at signup and again on every change. `users.email_verified_at`
is null until then. Migration 018 stamped every account that existed when it ran, so only new
signups start unconfirmed.

- **Links** copy the password-reset flow: `EmailVerificationService` stores the SHA-256 of a 32-byte
  token in `email_verifications` with the address being confirmed and a 24-hour expiry, and emails
  `${APP_URL}?verify=<token>`. One link per user per minute (the claim locks the user's row),
  counted separately for the account's own address and for a new one, so the signup link doesn't
  block fixing a typo straight away. A failed send releases the claim, and older links expire only
  once the email has gone. Not for the demo account. Token generation, hashing and `APP_URL` come
  from `singleUseLink.ts`, shared with password reset.
- **Confirming:** `App.tsx` reads `?verify=` like `?reset=` and shows `ConfirmEmailPage`, which calls
  `/ValidateEmailVerification` (a pure read) and confirms only on the button click, so mail scanners
  and link previews cannot use the link up. `/ConfirmEmail` claims the link, writes its address into
  `users.email`, stamps `email_verified_at` and expires the user's other links, in one statement
  ending in a `SELECT` (TypeORM returns `[rows, rowCount]`, not the rows, for a top-level
  `UPDATE … RETURNING`).
  If another account took the address meanwhile, `idx_users_email` fails the update, the claim rolls
  back, and the route answers `409` with a clear message.
- **The gate:** `authenticate` reads `email_verified_at` in the row it already fetches and sets
  `req.emailVerified`; `requireVerifiedEmail`, chained after it on the data routers, answers `403`
  `code: EMAIL_NOT_VERIFIED`, never `401` (which signs the client out). `/Me`, `DELETE /Account`,
  `/ResendVerification` and `/ChangeEmail` sit outside it. The profile carries `email`,
  `emailVerified` and `pendingEmail`, and `App.tsx` shows `EmailNotVerifiedPage` (check again,
  resend, "Wrong address? Change it", sign out) instead of the dashboard. If `/Me` fails, the
  dashboard renders without the account menu rather than blocking a verified user. `mountApi`
  mounts the public routers ahead of `authenticate` + `requireVerifiedEmail` on both prefixes.
- **Unconfirmed accounts** are deleted by the nightly purge 7 days after `created_at`
  (`UNVERIFIED_ACCOUNT_DAYS`), never the owner or demo. Until then the address counts as taken at
  `/CheckEmail` and `/Register`, because it is in `users.email`.
- **Changing email** (Settings, and the gate's "change it", both through `ChangeEmailForm`):
  `AuthService.requestEmailChange` checks the current password like `/Login`, with failures and
  taken addresses counted in the per-IP `rate_limit` (a wrong password is `403`, not `401`), then
  hands the link to `EmailVerificationService`. The new address is normalised, must not be in `users`, and lives only in
  `email_verifications` until confirmed, so it reserves nothing and `/CheckEmail` ignores it. The
  link goes to the new address; the old address keeps working until it is clicked, and gets a notice
  that a change was requested, except while the account is still unconfirmed (the old address may
  be a typo belonging to someone else).

### Two distinct "gates" (don't conflate)

1. **Frontend gate** (`App.tsx`, `isAuthenticated()`) — chooses which _screen_ renders. UX only; bypassable.
2. **Backend gate** (`authenticate` middleware) — protects the actual _data_. The real security.

---

## 7. Conventions & gotchas (READ BEFORE EDITING)

- **`shared` has a dual build.** After editing `packages/shared`, run
  `npm run shared:build` (builds CJS **and** ESM via two tsconfigs). `tsc -b` alone is insufficient
  and the frontend won't see new exports.
- **DB is `synchronize: false`** — schema changes need a **manual SQL migration** in
  `packages/backend/src/database/migrations/`. Editing an entity alone does nothing to the DB.
- **`users.user_id` is `GENERATED ALWAYS AS IDENTITY`** — inserting an explicit id needs
  `OVERRIDING SYSTEM VALUE`; bump the sequence with
  `SELECT setval(pg_get_serial_sequence('users','user_id'), (SELECT MAX(user_id) FROM users));`.
  Store `users.email` lowercase and trimmed; migration 016's check constraint rejects anything else.
- **Routes mount twice** — `/api/v1` and `/:stage/api/v1`. Protected routes go behind `authenticate`
  on both; public routes (login, registration, reactivation) on the unguarded mounts.
- **Frontend uses `verbatimModuleSyntax`** — use `import type { X }` for type-only imports.
- **`shared` compiles with Node libs (no DOM types)** — reach browser globals (`window`,
  `localStorage`, `CustomEvent`) via the typed `globalScope` shim in `apiClient.ts`, not directly.
- **CORS is configured on the API Gateway HTTP API, not (only) in Express.** When API Gateway CORS
  is enabled it _overrides_ Express's `cors()` for preflight. Every authenticated request carries
  `Authorization`, which triggers an `OPTIONS` preflight — so the gateway CORS must allow the
  `authorization` header (and `content-type`), methods `GET/POST/PUT/DELETE/OPTIONS`, and the
  frontend origin.
- **Lambda bundling:** native modules can't be bundled, so the backend uses none. `bcryptjs` and
  `jsonwebtoken` are pure JS (chosen deliberately) and bundle fine, as does
  `@aws-sdk/client-sesv2`. pdfkit font data (`.afm`) is added to the zip by the bundle script.
- **Layering:** thin route → service (business logic) → repository (TypeORM). Thread `userId` explicitly.
- **Frontend styling:** plain CSS, atomic-design components, everything from tokens. Light only.
  Headings are Libre Caslon Text, everything else Inter.
  - **Tokens** (`styles/tokens.css`): colours (mirrored in `shared/src/design/tokens.ts` for the
    PDF and email; the parity test fails on drift and follows `var()` references), the `--ink`
    every shadow and ring is mixed from, the chart scale `--chart-1…5` (with `--chart-income`,
    `--chart-expenses`, `--chart-savings`, `--chart-reference`), type, spacing, radii, control
    sizes, z-index and motion (`--dur-*`, `--stagger-step`). JS mirrors the two motion values it
    needs in `hooks/motion.ts`, which also turns animation off under reduced motion and when
    printing.
  - **Meaning → colour** lives only in `styles/tones.css`: set `data-tone="income|expenses|savings|warning"`
    and read `--tone`, `--tone-soft`, `--tone-border`. The `Tone` type is in `styles/tone.ts`.
  - **Atoms:** `Surface` (card; `reveal` fades it in on scroll, `revealIndex` staggers a row),
    `Button` (`primary` | `ghost` | `danger`), `Badge` (tone), `Icon` (Tabler, 1.5 stroke),
    `Select`, `Tooltip`, `Tabs`, `Modal`, `Skeleton`.
  - **Molecules:** `StatPill` (+ `WispyLines`, optional `hint`), `InfoTip`, `FloatingField`,
    `AuthShell`, `MonthNav`, `ChartCard`/`ChartGrid`, `ChartFrame`.
  - **Adding a chart:** a `ChartCard` (title, description, `period`, `wide`, `revealIndex`) around
    a `ChartFrame` (label, height, shadcn `config`), with Recharts inside. Take margins, axis props,
    reference-line styling, `seriesColor`, `seriesAnimation` and `AreaGradient` from
    `molecules/chartFrame`; colours from the `--chart-*` tokens via the config.
  - Every `button` gets the press ring from `interaction/pressFeedback.ts`; nothing to add per
    button.
- **Tailwind is only for shadcn components** (`src/components/ui`, e.g. `chart.tsx`).
  `styles/tailwind.css` imports Tailwind's theme and utilities but not its preflight reset, and
  maps the few shadcn variables onto our tokens. `tokens.css` is unlayered, so it wins wherever
  Tailwind's theme reuses a variable name (`--font-sans`, `--radius-*`, `--shadow-*`, …). Do not
  define shadcn's `--accent`: it would replace ours. The shadcn CLI cannot install from this
  folder; add a component by copying it from the registry
  (`https://ui.shadcn.com/r/styles/new-york-v4/<name>.json`) and pointing `cn` at `@/lib/utils`.

---

## 8. Build / dev / deploy

```bash
# install
npm install

# dev (all packages, watch)
npm run dev                # shared(watch) + backend + frontend concurrently
# or individually
npm run shared:build       # build shared first (dual CJS+ESM)
npm run backend:dev        # Express on http://localhost:3001
npm run frontend:dev       # Vite

# build everything
npm run build:all          # shared → backend → frontend

# deploy
# frontend: Cloudflare Pages builds on every push to main (npm run deploy is retired)
# backend: GitHub Actions (deploy-backend.yml) tests and deploys on pushes to main that touch
#          backend/shared/lockfile/Lambda scripts; run new migrations BEFORE pushing
npm run backend:deploy     # manual: build shared + bundle backend, then upload to Lambda via the AWS CLI
```

GitHub Actions signs in to AWS through the OIDC role `mtra-github-deploy` (secret
`AWS_DEPLOY_ROLE_ARN`), limited to `lambda:UpdateFunctionCode` on this function and to the `main`
branch. Setup: `docs/DEPLOYMENT.md` step 5. `test.yml` runs the tests on every push to main and on PRs.

Requires **Node 20.19+** (Vite 7). Tests: `npm test`. Lint: `npm run lint`.

### Scheduled account purge (EventBridge)

`AccountPurgeService` erases accounts whose deletion window (`DELETION_RETENTION_DAYS`) has lapsed,
and accounts whose email is still unconfirmed `UNVERIFIED_ACCOUNT_DAYS` (7) after `created_at`. It
never touches the owner or demo account.
EventBridge invokes the existing Lambda directly with a constant input, so the purge has no HTTP
route. `lambda.ts` branches on `event.task` before handing anything to Express.

The rule `mtra-purge-deleted-accounts` exists, created in the console under **Scheduler → Scheduled
rules (legacy)** on the `default` bus (custom buses cannot hold schedules): `cron(0 2 * * ? *)`,
target Lambda `MonthlyTransactionReportAnalysis`, with a console-created execution role to invoke it.
**The target input must be "Constant (JSON text)" set to `{"task":"purgeDeletedAccounts"}`.** Left
on the default "Matched events", the rule fires nightly, the event falls through to Express, and
nothing is ever purged. A night with nothing to purge logs only `START`/`END`/`REPORT`; an
`Initializing Express app` line at 02:00 means the input is wrong.

To recreate it from scratch without the console, fill `<ACCOUNT_ID>` into
`scripts/purge-schedule-target.json` and run:

```bash
aws events put-rule --name mtra-purge-deleted-accounts --schedule-expression "cron(0 2 * * ? *)" --region eu-central-1
aws lambda add-permission --function-name MonthlyTransactionReportAnalysis --statement-id mtra-purge-deleted-accounts --action lambda:InvokeFunction --principal events.amazonaws.com --source-arn arn:aws:events:eu-central-1:<ACCOUNT_ID>:rule/mtra-purge-deleted-accounts --region eu-central-1
aws events put-targets --rule mtra-purge-deleted-accounts --targets file://scripts/purge-schedule-target.json --region eu-central-1
```

That route authorises the invocation with a resource policy on the Lambda (`add-permission`) instead
of an execution role; either works, and only one is needed. `npm run backend:purge` runs the same
service locally against `DATABASE_URL`.

### Scheduled report emails (EventBridge)

`ScheduledReportService` emails last month's report to every active user who has auto-send on for
the period being run. Two rules, created in the console the same way as the purge rule, invoke the
Lambda directly:

| Rule                          | Schedule            | Constant input                                     |
| ----------------------------- | ------------------- | -------------------------------------------------- |
| `mtra-reports-start-of-month` | `cron(0 6 1 * ? *)` | `{"task":"sendScheduledReports","sendPeriod":1}`   |
| `mtra-reports-end-of-month`   | `cron(0 6 L * ? *)` | `{"task":"sendScheduledReports","sendPeriod":2}`   |

06:00 UTC is 08:00 SAST. `L` is the last day of the month, whatever its length. `sendPeriod` is the
`ReportSendPeriod` value, and an event without a valid one throws, so a mistyped input shows up as
FailedInvocations on the rule. Each send first claims its `report_log` row, inside a transaction that
locks the user's row, so EventBridge's at-least-once delivery and Lambda's retries cannot send twice;
a run that dies between claiming and sending leaves that user without that month's email instead.
A run returns `sent`, `skipped` (no report, or the month already claimed) and `failed` counts.

To recreate them from the CLI, fill `<ACCOUNT_ID>` into `scripts/report-start-of-month-target.json`
and `scripts/report-end-of-month-target.json`, then run the purge's three commands once per rule with
its name, schedule and target file. `npm run backend:send-reports -- StartOfMonth` (or `EndOfMonth`)
runs the same service locally and sends real email.

### Email (Amazon SES, `eu-central-1`)

Every email (reports, password resets, feedback) goes through SES from `SENDER_ADDRESS`
(`noreply@finance.davidoduntan.co.za`); nothing receives mail there and no mailbox keeps copies.

- **Identity** `finance.davidoduntan.co.za`: Easy DKIM, custom MAIL FROM
  `bounce.finance.davidoduntan.co.za`. DNS lives in Cloudflare: three DKIM CNAMEs
  (`<token>._domainkey.finance` → `<token>.dkim.amazonses.com`, DNS only), an MX and an SPF TXT
  on `bounce.finance`, and DMARC `p=none` on `_dmarc.finance`. The apex's own
  `v=spf1 -all` / `p=reject` records are separate and stay.
- **Production access** granted; account-level suppression list on for bounces and complaints.
- **Sending permission:** the Lambda execution role has the inline policy `AmazonSESPermissions`,
  which allows `ses:SendEmail`/`ses:SendRawEmail` on the identity only when `ses:FromAddress` is
  the sender address. Locally, sends use your AWS CLI profile.
- **Alarms:** `SES-BounceRate-High` (`Reputation.BounceRate` > 0.02) and `SES-ComplaintRate-High`
  (`Reputation.ComplaintRate` > 0.0005), hourly maximum, missing data not breaching, both notifying
  the SNS topic `ses-reputation-alerts` (email subscription to the owner). The alerts carry rates
  only, no addresses.

### Scheduled rate-limit cleanup (EventBridge)

`rate_limit` holds client IPs (personal information under POPIA), so a nightly rule deletes rows
whose 15-minute window is over. Correctness does not depend on it: reads ignore expired windows and
the upsert resets them, so the job only bounds retention to a day after an IP's last failed attempt.

| Rule                            | Schedule             | Constant input                       |
| ------------------------------- | -------------------- | ------------------------------------ |
| `mtra-purge-rate-limits-lambda` | `cron(30 2 * * ? *)` | `{"task":"purgeExpiredRateLimits"}`  |

02:30 UTC is 04:30 SAST, half an hour after the account purge. The console-created rule invokes the
Lambda through its own execution role. Create it like the purge rule, or fill `<ACCOUNT_ID>` into
`scripts/rate-limit-purge-schedule-target.json` and run the purge's three commands with this rule's
name, schedule and target file. A run returns `{ deleted }`. `npm run backend:purge-rate-limits`
runs the same delete locally against `DATABASE_URL`.

---

## 9. Config & secrets

- **Root `.env`** (backend reads it): `DATABASE_URL`, `JWT_SECRET`. Gitignored (`*.env*`).
- **Lambda env vars (prod):** set `DATABASE_URL` and `JWT_SECRET` on the function — local `.env`
  files do not ship.
- **Frontend:** `packages/frontend/.env.production` holds only `VITE_API_URL`. **Never put
  `JWT_SECRET` (or any secret) in the frontend** — the bundle is public and the repo is public.
- **Never commit password hashes.** Set them via the gitignored `*.session.sql` scratch file.
  `demo_data.sql` (fake data only) is safe to commit.
- **`SENDER_ADDRESS`** (root `.env` locally and on the Lambda) is the address every email is sent
  from through SES. The Lambda role's IAM condition names the same address, so change both
  together. A send without it fails and is logged as `SENDER_ADDRESS is not configured`.
- **`APP_URL`** (root `.env` locally, e.g. `http://localhost:5173/`; the Cloudflare Pages URL on the
  Lambda) is the base of password-reset and email confirmation links. It is read only on the server, never from the
  request, so a forged `Origin` cannot have a victim's token mailed as a link to another site.
  `/ForgotPassword` answers `500` while it is unset.

---

## 10. API endpoints

Mounted under `/api/v1` and `/:stage/api/v1`.

**Public:** `GET /health` · `POST /Login` · `POST /CheckEmail` · `POST /Register` ·
`POST /ReactivateAccount` · `POST /ForgotPassword` · `POST /ValidatePasswordReset` ·
`POST /ResetPassword` · `POST /ValidateEmailVerification` · `POST /ConfirmEmail`

`CheckEmail` takes `{ email }` and answers `{ available }`. `Register` takes
`{ firstName, lastName, email, password }` and answers like `/Login`; `400` for a missing or
over-256-character name, an invalid email or a password that fails `passwordProblems`, `409` for
a taken email. Both answer `429` once the IP is rate-limited, and neither ever returns `401`.

`ForgotPassword` takes `{ email }`: `400` for an invalid format, otherwise always `200`
`{ message }` with the same text. `ValidatePasswordReset` takes `{ token }` and answers
`{ firstName }`. `ResetPassword` takes `{ token, password }`, answers `204`, and `400` when the
password fails `passwordProblems`. Both answer `404` for an unknown link and `410` for a used or
expired one.

`ReactivateAccount` is public because a deactivated user cannot hold a token; the password is the
gate, exactly as on `/Login`. A deactivated login answers `403` with `code: ACCOUNT_DEACTIVATED`
and `retentionEndsAt` — not `401`, which `apiClient` turns into a forced logout.

**Protected** (require `Authorization: Bearer`):
`GET /GetReportForMonth` · `GET /GetTrendAnalysis` · `POST /RetrieveDashboardDetails` ·
`POST /SaveReportInformation` · `POST /ProcessStatementFile` (multipart CSV; `bank` is required
and must be a `Bank` member) ·
`PUT /UpdateTransactionCategories` · `GET /GetCategories` · `GET /GetBudgetForMonth` ·
`POST /SaveBudget` · `GET /GetLatestBudget`

`ValidateEmailVerification` takes `{ token }` and answers `{ firstName, email }`; `ConfirmEmail`
takes `{ token }` and answers `204`, or `409` when another account took the address meanwhile.
Both answer `404` for an unknown link and `410` for a used or expired one.

Every protected route except `/Me`, `DELETE /Account`, `/ResendVerification` and `/ChangeEmail`
answers `403` with `code: EMAIL_NOT_VERIFIED` for an account whose email is unconfirmed.
`POST /ResendVerification` answers `{ sentTo }` (the pending address if there is one), `400` when
nothing needs confirming. `POST /ChangeEmail` takes `{ email, password }` and answers `{ sentTo }`;
`403` for a wrong password, `409` for a taken address, `400` for the current one. Both answer `403`
for the demo account, `429` during the one-minute cooldown or once the IP is rate-limited, and `502`
when the email could not be sent.

`DELETE /Account` (protected) requests deletion of the caller's own account — the id comes from
the token, never the body.

Report emails (protected, and `403` for the demo account, whose email is `admin`):
`POST /EmailReport` emails the caller the report for `{ month, year }`, answering `404` when that
month has no report and `429` after five manual sends in 24 hours.
`GET /ReportConfig` and `PUT /ReportConfig` read and save `{ autoSend, sendPeriod }`.

Public routes other than `/Login` and `/ReactivateAccount` never return `401`, because `apiClient`
clears the session on any 401.

---

## 11. Decisions log (with rationale)

- **Real login over a shared-secret "demo gate"** — cleaner; the demo is a legitimate user account, not a hack.
- **Open registration replaced owner-minted invite links** — anyone can create an account in two steps (details, then password) and is signed straight in. No email verification. Next reveals whether an email is taken, which makes `/CheckEmail` an account-enumeration oracle; accepted for the usability, and slowed by counting each taken result as a failed attempt in the shared per-IP rate limit. The email check is one probe of the unique `idx_users_email` index; no cache or Bloom filter, which would not pay off at this size. The `user_invites` table is dropped in migration 015.
- **Password reset by emailed single-use link** — open registration left no owner to re-invite someone who forgot their password. The response is the same whether or not the email has an account; links last 1 hour, and once a new link's email has gone out, older links expire, so a failed send never leaves the user without a working link. A 5-minute per-account cooldown stops someone flooding a victim's inbox. Only the token's SHA-256 is stored: 32 random bytes cannot be guessed, so no salt or work factor is needed. Validation is a pure read, and the claim plus the password update are one data-modifying CTE, so two tabs cannot both use one link. The link's base is the server-side `APP_URL`, never the request. The demo account cannot reset.
- **A reset signs out every other session through `users.password_changed_at`, not a token blocklist** — `authenticate` already reads the user's row on every request, so comparing the JWT's `iat` costs nothing extra. `iat` has whole-second precision, so a token issued in the same second as the change is accepted; that lets the user sign in straight after resetting, at the cost of a one-second window for an older token.
- **Password rule: 8+ characters with a lowercase letter, an uppercase letter and a number, at most 72 bytes** — 72 bytes is bcrypt's input limit; anything past it is silently ignored, so a longer password would give a false sense of strength. The rule lives in `shared` (`passwordProblems`) so the live checklist and the route cannot disagree.
- **`OWNER_USER_ID` constant over an `is_admin` column** — there is exactly one owner; a role column buys only a hypothetical second admin and is a 10-minute migration if that ever changes.
- **Demo = normal `user_id=2` with SQL-seeded fake data (Jan–May 2026)** — exercises the real API (incl. live category edit + save), fully isolated.
- **JWT (stateless) over server sessions** — no session store; fits SPA + Lambda. Trade-off: no easy pre-expiry revocation (rotating `JWT_SECRET` logs everyone out).
- **Token in `localStorage`** — simple, survives reload. Known trade-off: readable by JS (XSS exposure); a hardened setup would use httpOnly cookies + refresh tokens. Acceptable for a personal demo.
- **`bcryptjs` + `jsonwebtoken` (pure JS)** — avoid native-module Lambda bundling pain.
- **Per-user scoping enforced server-side** (`updateTransactionCategories` and budget saves scoped to `req.userId`) — closes cross-tenant read/write holes.
- **Logout via `window` CustomEvent** — `apiClient` lives in framework-agnostic `shared`, so it can't touch React state directly; the event bus decouples them. (Callback-registration or a state store are the common alternatives if this grows.)
- **CORS handled at API Gateway (HTTP API)** — one place, applies to all routes, auto-answers OPTIONS preflight; must allow the `authorization` header.
- **CORS origin left permissive** — the gate is the token, not the origin.
- **`report_log` carries `user_id`, not just `report_analysis_id`** — the user was meant to be derivable through the report, but that FK is `ON DELETE SET NULL`, so a row whose report was deleted could no longer be attributed or purged. Row 5 was already in that state when migration 008 backfilled it.
- **Atomic-design frontend + centralised `tab-shared.css`** — reduce per-feature CSS duplication; new tabs reuse the shell classes.
- **Classification reference data lives in the database, not JSON** (`category`, `merchant`, `merchant_pattern`) — merchant rules have to grow as users arrive, and a bundled JSON file meant a rebuild and redeploy to add one row. Global by design: these are the app's best-effort defaults, and a user corrects what they disagree with in the transactions tab.
- **`merchant_pattern` is read `ORDER BY LENGTH(pattern) DESC`** — matching is first-hit, and `Uber Eats` only ever beat `Uber` because it sat earlier in the JSON array. A table has no inherent order, so the length sort is what preserves that precedence. Pinned by a test.
- **`merchant.default_category` is nullable** — FNB is recognised as a merchant but has no category, and that is correct for a bank: the merchant does not determine what the transaction was for. Such merchants resolve a name and then fall through the ladder.
- **Merchant rules are loaded once at boot**, not per request — they are global and change rarely, so a rule edit needs a restart. Still strictly better than the rebuild-and-redeploy it replaced.
- **One parser per bank behind a `Record<Bank, BankStatementParser>` registry** — the two exports share nothing but a CSV grid: FNB has a fixed seven-row preamble and one description column, Standard Bank interleaves branch/account/balance rows with the transactions and splits the description over two columns. Branching inside one parser would have meant a conditional per field. A new bank is a new file plus one registry line, and the `Record` key means the enum does not compile until that line exists.
- **`getStatementData` returns raw rows; header handling moved into the parsers** — how many rows to skip is bank knowledge, and Standard Bank has no fixed count to skip at all (its metadata rows are identified by content, not position).
- **A row that yields an unparseable date or amount is never carried as NaN, and how it fails depends on how many others did** — a NaN amount would otherwise reach the report totals and be persisted. If *no* row reads, the likely cause is a file uploaded under the wrong bank, and `EmptyStatementError` names the bank that was selected so the user can see the mismatch. If *some* read and some do not, the file is corrupt in a way that would produce a plausible-looking but understated report, so `MalformedStatementError` rejects the upload rather than persisting a short one. Every row reaching that point has already been identified as a movement by the bank's own layout, so there is no third case where dropping is legitimate.
- **The user picks their bank from a dropdown; the selection alone chooses the parser** — a user can be expected to know which bank a file came from. Detecting the bank from the file's contents was considered and rejected as over-engineering. A wrong selection cannot write a wrong report: each parser recognises only its own rows, so either file read as the other bank yields zero transactions, and the upload fails with an `EmptyStatementError` naming the selected bank. `bank` is required on `/ProcessStatementFile` rather than defaulted, so the API never assumes a choice the caller did not make.
- **The bank is chosen per upload, not stored on the user** — it is a property of the file, not of the person; one user can hold accounts at both banks.
- **Account deletion deactivates immediately and erases after 60 days** — POPIA s.24 needs a deletion route and s.14(4) needs the erasure to actually happen. Deactivating on request is what lets the 60 days be characterised as dormant storage rather than continued processing; the window itself is only defensible because the user can cancel it by signing in, which is the lawful purpose (account recovery) that justifies holding the data at all. The dialog copy is the disclosure until a privacy policy exists — if the two ever disagree, the policy is the promise and the code is the breach.
- **The purge is a scheduled sweep over `deletion_requested_at`, not a schedule created per request** — a one-off EventBridge schedule per deletion splits the state across Postgres and AWS with no transaction spanning them, so a failed `DeleteSchedule` on reactivation would erase the data of a user who had successfully cancelled. It would also need `iam:PassRole` on an internet-facing Lambda. The sweep makes the `users` row the single source of truth, is idempotent, and is self-healing: a failed night is caught the next night, so a run can be late but never missed. It can only ever delete *late*, never early.
- **EventBridge invokes the Lambda directly rather than a GitHub Actions cron hitting a route** — the cron pattern the old `monthly-report.yml` used can only reach the app over HTTP, which would mean a public, internet-reachable endpoint whose job is to permanently delete user data. EventBridge invocation means no such endpoint exists. Secondary: GitHub disables scheduled workflows after 60 days of repository inactivity, which would stop the purge silently. Cost accepted: the rule lives only in the AWS account, so the CLI commands are recorded in §8.
- **The purge issues explicit ordered `DELETE`s instead of relying on cascades** — the `ON DELETE` behaviour of `reportanalysis.user_id` and `transaction.user_id` is declared nowhere in this repo, and `user_pay_day`, `report_config` and `report_log` are `NO ACTION` and would block the final delete. Explicit order does not depend on what the live schema happens to say. `report_log` is deleted by `user_id`, which also reaches rows whose report is already gone.
- **`UNDELETABLE_USER_IDS` is one array, not two checks** — the owner's account holds the real data; the demo account is a shared public login anyone could destroy. The route guard and the `canDeleteAccount` profile flag read the same list so they cannot drift apart, and the flag is computed server-side so the frontend never re-derives the rule.
- **`authenticate` reads `users.is_active` on every request, so the middleware is no longer pure JWT verification** — a token lives 7 days, so signature-only auth left a deactivated user's other devices fully privileged until it expired, writing rows the purge would later erase. That also broke the POPIA argument the feature rests on: 60 days is defensible as *dormant storage*, not as continued processing. The cost is one indexed primary-key lookup per authenticated request, on requests that already hit Postgres. A DB failure returns 500, never 401 — a blip must not sign everyone out.
- **The purge re-checks `deletion_requested_at` under `FOR UPDATE` inside each transaction** — the expired set is read once outside any transaction, so without the re-read a reactivation landing between the SELECT and that user's DELETE would be overwritten and a user who successfully cancelled would still be erased. This is the same dual-write race the per-request-schedule design was rejected for; the sweep is only immune to it because of this guard.
- **`reactivate` requires a pending deletion, not merely a matching password** — without that check the route is a second unauthenticated login endpoint that skips the `is_active` gate and re-enables any disabled row, and it writes to `users` on every call including failed guesses.
- **A deactivated account with no `deletion_requested_at` gets no deletion date** — the earlier `?? new Date()` fallback advertised an erasure at today + 60 days that slid forward on every retry and that the purge would never perform, since it only selects rows with a non-null timestamp. `AccountDeactivatedError.retentionEndsAt` is nullable and the route omits `code`/`retentionEndsAt` when it is null, so the frontend shows the message without offering reactivation.
- **`DELETION_RETENTION_DAYS` lives in `shared`, not the backend** — the delete dialog states the number as the user's only disclosure of the retention window until a privacy policy exists, so a hardcoded "60 days" in that copy would be a disclosure defect the moment the constant moved. Purge, login date and dialog copy now read one source.
- **The deactivated-account check runs after `bcrypt.compare`, not before** — checking first would make `/Login` an oracle for which email addresses have accounts.
- **The report send period is an enum stored as its number** — `ReportSendPeriod` (1 = StartOfMonth, 2 = EndOfMonth) lives in `shared` because the backend validates it, the Settings dropdown renders it and the EventBridge event carries it. The column is a `SMALLINT` with a `CHECK`, and the code maps the number to its meaning; `report_log.source` follows the same rule. Values are explicit and start at 1, so reordering members cannot change what a stored number means. The two options are written out as a list and `isReportSendPeriod` checks against it, rather than reading the numeric enum with `Object.values`, which also returns its member names.
- **Two monthly EventBridge rules, not a daily sweep like the purge** — reports only go out on the 1st and the last day, and EventBridge's `L` resolves the last day for any month length, so the code has no calendar logic. A daily rule would wake the function about 28 times a month for nothing; the purge is daily because it needs day-level timing. One schedule per user was rejected for the same reason as for the purge: state split across Postgres and AWS with no transaction spanning both.
- **Both send periods email last month's report** — a month's report is not complete until that month's pay day has passed, so emailing the month that is ending would fail for anyone paid in its last days. "End of the month" instead gives the user the whole month to upload last month's statement.
- **A scheduled send runs once and is not retried** — if last month's report is missing on the day, that month's email is skipped and the user can send it with the button.
- **Every report email claims its `report_log` row before sending, under a lock on the user's row** — a check of `report_log` that only gets its row after the 4–8 s send lets simultaneous button clicks all pass the daily cap, and lets a duplicate EventBridge delivery or a timeout after the send email someone twice. Writing the row first isn't enough on its own, because requests arriving together all run their check before any has inserted; `SELECT … FOR UPDATE` on the user's row makes them take turns, the same guard the purge uses. The row starts `email_sent = false` and is marked sent afterwards, so a failed insert means no email rather than an unrecorded one. The cost: a run that dies between claiming and sending leaves that user without that month's email. The SQL lives in `reportRepository`, per the route → service → repository layering.
- **No report PDF is stored** — nothing ever read `report_log.pdf_data`; the PDF is reproducible from data already in Postgres; and measured Lambda peaks (138–141 MB of 256 MB) were the same whether or not a PDF was built, so storing it bought nothing and kept the most sensitive artefact in the system. Migration 009 clears the column before dropping it, because a dropped column's values stay in rows that are never rewritten. Clearing only marks the old rows dead, so `VACUUM report_log` (Postgres's command for physically removing dead rows) is run once by hand afterwards: the automatic cleanup waits for 50 dead rows, and this table has far fewer. Neon's restore history keeps the old pages until its retention window passes.
- **Manual report emails are capped at 5 per user per 24 hours, counted in Postgres** — every email goes out through one SES account, whose bounce and complaint rates decide whether it may keep sending, so one user scripting the button could put everyone's emails at risk. An in-memory limiter would only cover one warm Lambda container. The count is taken inside the claim, so simultaneous clicks cannot all pass it. It counts sent emails plus claims from the last two minutes that may still be sending; failed sends don't use up the allowance.
- **The "Email this report" button only shows on months that have a report** — an empty month already says "No report for <Month>" with the upload box under it, so a button there only led to a dialog repeating it. The server's plain `404` covers the rare race.
- **The demo account cannot email reports** — its email is `admin` and anyone can sign in to it. `canEmailReports` is computed server-side like `canDeleteAccount`, and `requireCanEmailReports` reads the same predicate.
- **A failed email logs the SES error name and status, not the error** — an SES rejection's message can name the recipient, which would put every failing user's email into CloudWatch. `describeSendError` keeps only `name` and `httpStatusCode` for AWS service errors (those with `$fault`), so network errors still log their message, and the services throw `ReportEmailSendError` / `FeedbackSendError` instead of the raw error.
- **A failed email logs the SES error name and status, not the error** — an SES rejection's message can name the recipient, which would put every failing user's email into CloudWatch. `describeSendError` keeps only `name` and `httpStatusCode` for AWS service errors (those with `$fault`), so network errors still log their message, and the services throw `ReportEmailSendError` / `FeedbackSendError` instead of the raw error.
- **Protected routers are mounted as one chain per prefix** — each `app.use('/api/v1', authenticate, router)` runs `authenticate`'s `is_active` query again, so separate mounts cost budget routes two lookups and would have cost report routes three.
- **AI-assisted categorisation was built and then removed** — it was never able to make a successful call (no credits), so its quality was unknown, while it carried batching, a timeout budget, a consent flag, a demo-account block and an SDK dependency. Revisit once the DB-backed rules show how big the remaining gap actually is.
- **All email moved from personal Gmail SMTP to Amazon SES, PDF still attached** (decided 2026-10-25, built 2026-11-18) — Gmail kept every sent report, PDF included, in the owner's Sent folder, where the account purge cannot reach it, and authenticated with a long-lived app password. SES keeps no mailbox, sends with the Lambda's IAM role instead of a password, signs with DKIM, and runs in `eu-central-1` alongside the rest of the stack, so it adds no new operator or country to disclose. Cost at this volume is cents a month; leave the dedicated IP and Virtual Deliverability Manager add-ons off. A notice-only email with an in-app PDF download was considered — it would keep financial data out of inboxes entirely — but was rejected in favour of the convenience of the report arriving in the inbox. The consequence to disclose: a user's own inbox keeps the reports they were sent, and deleting the account cannot erase those. Reports, password resets and feedback all send from one `SENDER_ADDRESS` on the subdomain `finance.davidoduntan.co.za`, so the personal site's apex DNS is untouched and DMARC aligns without buying a domain. `FromEmailAddress` is passed as the bare address because nodemailer otherwise hands SES the From header with its display name, which the role's `ses:FromAddress` condition does not match.
- **The monthly report is calculated once in `shared`, and the PDF only draws it** (2026-11) — `buildMonthlyInsights` turns the month, up to 6 earlier reports, the budget and each month's drawdown into one `MonthlyInsights` object; `PdfReportBuilder` lays it out and does no maths. The calculations are pure, so they are tested without building a PDF, and the frontend can use them if the dashboard ever shows comparisons. pdfkit + hand-built SVG was kept: it needs no headless browser or chart service on Lambda.
- **The comparison is the average of up to 6 earlier reports, whatever the gaps** — "previous months" means the most recent reports dated before the report month, not calendar months, so a user with gaps still gets a comparison. The wording follows the data: "last month" / "the last N months" only when the reports run back without a gap, otherwise "your April 2026 report" / "your last N reports". A category missing from a month counts as R 0 in its average; a month with no drawdown is left out of the halfway average.
- **The PDF is the report; the email carries no insight text** — a user should be able to keep the PDF in a folder and have everything, without going back to the email.
- **"Unusual transactions" was replaced by the payments behind each increase** — the first version flagged expenses of R 1 000+ at 2× the payee's (or category's) usual amount. The thresholds were arbitrary and the category fallback flagged almost any first payment somewhere new. "Biggest changes" now lists each increased category's 3 largest payments this month, with the bank description (users recognise it more readily than the merchant) and a "New payee" mark, so every row answers a question the report has already raised.
- **A recurring payment is a payee charged exactly once a month** — "seen in 3 months running" listed grocery shops as subscriptions. The report flags Steady / AmountChanged (≥ 5%) / New / Stopped, sorted so the 12-row cap never drops a flagged one, and the Trends tab's recurring chart uses the same once-a-month rule through the shared `chargesByPayee`.
- **Payees are matched on a cleaned key, not the raw description** — `payeeKey` uses the merchant when there is one, and otherwise the description with masked card numbers, dates and numbers of 4+ digits removed, lowercased. Without it, a debit order whose reference changes every month never looked recurring and was always a "New payee". Two payees whose descriptions differ only by a long number now merge, which is rarer and less misleading. Not validated against real statements yet (§12).
- **Savings is not a spending category anywhere** — `isSpendingCategory` / `isIncomeCategory` in `shared` replace four slightly different checks. The dashboard's Top Spending Categories previously included Savings, so its "% of spending" now divides by expenses only.
- **Email addresses are verified at signup, and again on every change** (decided 2026-11-22) — without verification, a user who mistypes their address sends their own monthly reports (bank data) to a stranger, and the real owner of that inbox can use "Forgot password" to take the account over. Verifying only before the first report email was considered: about half the work and no signup friction, but it leaves the takeover path open and still lets junk signups through. Verifying at signup closes both, at the cost of every new user leaving the app once to confirm. Users can also change their email in Settings, and a new address needs the same confirmation before it takes effect. How it works is in §6 Email verification.
- **The rate-limit cleanup deletes expired rows, not the whole table** — truncating at a fixed time would also clear active lockouts, so anyone blocked just before it runs would get fresh attempts. Deleting only rows whose window has passed removes nothing that still counts, and uses the same `FAILED_ATTEMPT_WINDOW` as the read and the upsert so "expired" means one thing.
- **Statement balances are stored, and the drawdown is drawn from them** (2026-12). It used to start from zero and take each row's direction from its category, so money already in the account was ignored and recategorising a refund flipped it into spending.
  - **Days are added up by date:** `opening_balance` plus every `balance_change` dated so far. The bank's own row balance is not used for this, because FNB lists card purchases up to three days late: in one real 67-day export the last row of a date disagreed with that date's total on 16 of 41 days.
  - **`balance_change` is the signed amount as the bank gave it.** `amount` is absolute and `type` follows the category, so neither survives a recategorisation.
  - **`balance_after` is stored but not shown anywhere yet.** CSVs are not kept, so it could not be added to past months later.
  - **A cycle's balances come from the whole file, not its `OPEN`/`CLOSE` records,** since a file can cover 90 days. Within one file, a cycle closes on the balance the next one opens with. Across separate uploads the two differ when a transaction posts after the earlier file was downloaded. It is then in neither month's report, so the chart says so when consecutive cycles disagree and asks for the earlier month to be uploaded again. Nothing is added to the earlier report automatically, because it may already have been emailed.
  - **No opening balance means an estimate.** It is left out when the file does not add up (FNB: each row against the one before; Standard Bank: `OPEN` plus every row against `CLOSE`), which drops `balance_after` too, or when the file has no transaction on or before the cycle's first day. FNB prints 0 as the balance of purchases it has not processed yet and lists them first, so those rows skip the check and their balance is worked out. `balance_change` is always stored. The upload still succeeds, and the chart is labelled an estimate.
  - **The line stops at the last transaction.** A file can end before the cycle does, so a balance is never carried forward to a day it is not known for. The estimate still runs to the end of a finished cycle.
  - **Standard Bank stays on CSV.** Its XLSX adds a balance per row, but adding up the CSV gives the same figures; the XLSX has text dates with the year on a separate row and would need a new library.
- **Bank-style redesign** (2026-11-29). The goal was to look like a bank rather than a template.
  - **Palette and fonts.** A white→warm-grey page (`#F4F4F2`) with slate-black ink, Libre Caslon Text headings and Inter body text, both free.
  - **Light only.** Dark mode was removed to keep one palette done well. The PDF and emails pick up the new neutrals through `THEME.light`.
  - **Data colours unchanged.** The income, expenses and savings colours are the same as before, so meaning carries over.
  - **Pills.** A stat is shown as a neutral pill, with thin strands in its data colour instead of a tinted fill.
  - **Icons.** Tabler at 1.5 stroke everywhere, through the `Icon` atom.
  - **Charts.** They are shadcn's Recharts wrappers, with Tailwind added only for them and no preflight, so the rest of the app is untouched. They use one ink family in five shades (`--chart-1`…`--chart-5`) rather than the data colours, show short rand or percent steps on the value axis (`VALUE_AXIS_PROPS`), and carry no written conclusions: only the dates a chart covers go under it (`period`). Series with free-text names (categories, merchants) get positional keys (`s0`…), because shadcn turns config keys into CSS variable names.
  - **Motion.** Kept restrained: a scroll reveal, charts animating once in view, a press ring on clicks and a sliding tab underline. All of it is off under `prefers-reduced-motion`.
  - **Login.** A centred white card on a dark page, with a portrait photo anchored at full height on wide screens so it is never upscaled. "Remember my email" stores only the email, in `localStorage['remembered-email']`.

---

## 12. Outstanding / deferred

- [x] **Migration 004 fully applied to Neon** — `user_invites` plus its indexes, and
      `idx_users_email` (held back initially while a second branch shared the database, applied once
      that branch finished). Login resolves users by email alone, so the unique index is what keeps
      that lookup deterministic.
- [x] **Migration `015_drop_user_invites.sql` applied to Neon** (2026-11-01), after the
      registration code was deployed.
- [x] **Migration `016_users_email_normalised.sql` applied to Neon** (2026-11-01).
- [ ] **API Gateway route throttling on `/CheckEmail` and `/Register`** (5 req/s, burst 10). The
      per-IP `rate_limit` table only counts taken emails, so new-email checks and successful
      registrations are unthrottled. Deliberately not done in app code — an in-memory limiter only
      covers one warm Lambda container.
- [x] **Migration `017_password_resets.sql` applied to Neon** (2026-11-01). Additive, so it was
      safe before deploying; the new `authenticate` fails every request without it.
- [ ] **Set `APP_URL` on the Lambda** to the Cloudflare Pages URL before deploying the reset code.
- [ ] **API Gateway route throttling on `/ForgotPassword`**. The per-account cooldown stops inbox
      flooding but not one IP probing many addresses.
- [ ] **No "your password was changed" email.** Sending one after each reset would tell the real
      owner if someone else reset their password.
- [x] **Email verification at signup, plus changing email in Settings** (decision in §11;
      built as described in §6 Email verification). Before it goes live:
      - [ ] **Check `\d users` on Neon, then apply `018_email_verification.sql`.** It adds
        `email_verified_at` and stamps every existing account verified in the same step, adds
        `users.created_at` (the purge's 7-day clock), and creates `email_verifications`. Additive,
        so apply it before deploying: the new `authenticate` and `/ResetPassword` fail without it.
      - [ ] **Deploy the backend** (`APP_URL` must be set on the Lambda; it is the base of the
        verification links too) and push the frontend.
      - [ ] **Try it end to end once deployed:** register with a real inbox, confirm from the email,
        change email in Settings, and check the old address gets the notice. Not exercised against
        a database or SES yet; only the unit tests have run.
- [ ] **`/ForgotPassword` timing reveals whether an account exists** — a real account waits on
      the send, an unknown email answers at once. Accepted: `/CheckEmail` already reveals this.
- [x] **Reset emails come from personal Gmail SMTP** — now sent through SES (§8 Email).
- [x] **No email verification** — now verified at signup and on every change (§6). An unconfirmed
      address stays taken for up to 7 days, or until its real owner resets the password.
- [ ] **Account enumeration via `/CheckEmail`** — accepted by design (§11), throttled only by the
      shared per-IP rate limit.
- [x] **`/TriggerMonthlyReport` removed.** Replaced by the protected `/EmailReport` and the two
      EventBridge report rules; its GitHub workflow is deleted.
- [x] **Migrations 007–009 applied to Neon** (2026-09-25): `report_config` seeded with the owner on
      `StartOfMonth`, `report_log` backfilled to user 1 / `Scheduled`, `pdf_data` cleared and dropped.
- [ ] **Report emails rollout.** Deploy the backend and frontend, merge so the old GitHub workflow is
      gone before 1 Oct 08:00 UTC, then create the two rules (§8).
- [ ] From the same security review, still open: `cors({ origin: '*' })`, no rate limit on `/Login`,
      and no `fileSize` limit on the multer upload (`memoryStorage` + untrusted users).
- [x] **Migration `006_add_account_deletion.sql` applied to Neon**, and the full flow verified
      against it end to end: delete → other sessions locked out → deactivated login → reactivate
      → delete → purge, including a `report_log` row erased rather than orphaned.
- [x] **EventBridge purge rule created** (see §8).
- [x] **Account deletion deployed** and the purge rule enabled (2026-09-24).
- [ ] **A failed purge or scheduled report raises no alarm.** `AccountPurgeService` and
      `ScheduledReportService` catch each user's error so one bad account cannot block the rest,
      which means the Lambda still reports success; the failure is only a `Failed to purge user N`
      or `Report for user N failed` log line. Add CloudWatch metric filters + an alarm on those two.
      `User N: no report for …` is an expected skip, not a failure — keep it out of the alarm.
- [x] **The delete dialog overstated what happens to emailed PDFs.** The "report PDFs generated and
      emailed to you" line is removed: no PDF is stored, so there is nothing to erase.
- [x] **Switch all email from Gmail SMTP to Amazon SES** (decision in §11, setup in §8 Email).
- [ ] **SES go-live.** Set `SENDER_ADDRESS` on the Lambda before deploying the SES code, then
      send one of each email to the owner and check SPF/DKIM/DMARC pass and that CloudWatch holds no
      addresses. Afterwards: delete the old reports from the Gmail Sent folder, revoke the Gmail
      app password, remove the old Gmail credential env vars from the Lambda (and from Windows
      Credential Manager if present), and after a few weeks of passing DMARC raise
      `_dmarc.finance` to `p=quarantine`.
- [ ] **Scheduled reports run in one invocation per period.** With a 30 s timeout and 4–8 s per
      send, one run fits a handful of users; a timeout is retried by Lambda, and the retry skips
      anyone already claimed. Two cheap savings per send if it gets tight: load the month's report
      once (`getReportForMonth` and `getReportIdForMonth` each run the same transaction-joined
      query); the SES transport is already shared across sends. After that,
      raise the function timeout (direct invocations are not bound by API Gateway's 30 s), then
      fan out through SQS.
- [ ] **No privacy policy or terms of use exists** — the deletion dialog currently carries the only
      disclosure of the 60-day window. The policy must state the same 60 days and the same list of
      what is erased, and name account balances among the data stored.
- [ ] **CloudWatch log-group retention is still unset** (defaults to never expire). The transaction
      description no longer reaches the logs, but the catch-all `console.error('Unhandled error:')`
      in `app.ts` can still surface SQL parameter values. One `aws logs put-retention-policy` away.
- [ ] **Auth feature end-to-end runtime verification** across environments (login both accounts,
      logout/switch, 401 → login). Builds pass; prod login works after the API Gateway CORS fix.
- [ ] Active branch for the auth work: `feature/auth-demo-account` (off `main`) — merge when validated.
- [x] Deletion work (`feature/account-deletion`) merged into `main`.
- [ ] Active branch for the report emails work: `feature/report-emails` (off `main`).
- [x] Report redesign (`feature/monthly-report-insights`) merged into `main` and built.
- [ ] **Send the redesigned report through SES once** with the owner account and check it end to
      end. So far it has only been generated locally to a file.
- [ ] **Check `payeeKey` against real statements** — count merchant-less transactions that match
      across months with the raw description versus the cleaned key, and list the ones that still
      don't, before trusting "New payee" and recurring payments on real data.
- [ ] **A merchant rule added later splits a payee's history** — older months keep the blank
      merchant (matched by cleaned description), newer ones get the merchant name, so for a month or
      two the payee shows as new / stopped. Fix if it bites: re-resolve merchants with the current
      rules (`TransactionInfoHandler`) when the report is built, without touching stored rows.
- [ ] **`seeds/demo_data.sql` is out of date.** The demo account in Neon now has March–October 2026
      in one consistent style (rent, debit orders, budgets), loaded by hand; the seed still holds the
      old January–May data, and running it wipes everything newer.
- [ ] Consider httpOnly-cookie token storage + short-lived tokens + refresh if this ever grows beyond personal use.
- [ ] **Migration `005_standard_bank_fee_patterns.sql` is not yet applied to Neon.** Standard Bank
      names its charges differently to the patterns seeded in `004` (`FEE-ELECTRONIC ACCOUNT
      PAYMENT`, `FEE: PAYMENT CONFIRM - EMAIL`, `MONTHLY MANAGEMENT FEE`), so until it is applied
      those rows resolve no merchant and land in Miscellaneous. Rules load once at boot, so the
      backend needs a restart afterwards.
- [ ] **Transactions already stored under `Standard Bank -> Income` are still wrong.** The rule
      itself is fixed (migration `004` now seeds `NULL`, like `FNB`, and carries an `UPDATE` for
      databases that already ran the earlier version), but rows written before that keep
      `Category: Income` with `Type: Expense`. They correct themselves on re-upload of the month,
      or via the Transactions tab, which now moves the `type` with the category.
- [ ] **`Sandton City Parking` has no default category.** It previously mapped to `Parking`, which
      is not one of the 14, so it rendered as a blank dropdown; the new foreign key made that
      unrepresentable and it was seeded `NULL` rather than inventing a value. `Transport` is the
      obvious answer if you want one.
- [ ] **Corrections are still wiped when a month is re-uploaded** — `saveDashboardDetails` deletes
      and re-inserts every transaction row. Only bites on re-upload of the same month; a per-user
      override store was built for this and deliberately cut as over-engineered for the user count.
- [ ] **No UI for editing merchants, patterns or categories** — they are maintained by SQL. Worth a
      management screen if a second user starts needing their own rules.
- [x] **Apply `019_shorter_category_display_names.sql` to Neon.** Renames two display names
      ("Groceries & Supermarkets" → "Groceries", "Subscriptions & Memberships" → "Subscriptions");
      `name` keys are untouched, so it is safe before or after deploying.
- [ ] **Apply `020_add_statement_balances.sql` to Neon before pushing the balances work to `main`.** The
      entities select the new columns, so every report query fails without them. Reports saved earlier
      have no balances and show the estimate until their month is re-uploaded.
- [ ] **Every credit counts as income**, including refunds, money back from savings and transfers from
      the user's other accounts. Left as it is by decision (2026-12); `balance_change` now holds what a
      fix would need.
- [x] **Trend Analysis changes** (decided 2026-11-29; build on a branch after the redesign, in
      `organisms/trendAnalysisTab/TrendAnalysisTab.tsx`):
      - **Replace Recurring Transactions with Monthly Cash Flow.** Each month's net surplus or
        deficit, `TotalIncome − TotalExpenses − TotalSavings` (the same figure as the Overview
        headline), as bars above and below a zero line, with surplus and deficit in
        different ink shades. Same months as the rest of the tab (up to 12). The recurring chart
        goes because recurring payments are flat by nature, so on real data it only drew straight
        lines. Remove its `recurringMerchants` / `recurringData` / `recurringConfig` code, but keep
        `chargesByPayee` in `shared`: the PDF insights still use it.
      - **Add an Expense Rate chart beside Savings Rate**: `TotalExpenses / TotalIncome`, mirroring
        Savings Rate (`TotalSavings / TotalIncome`). It goes above 100% in a month that overspends;
        let it, since that is the point of the chart.
      - **New order:** Savings Rate and Expense Rate side by side, then Net Position at full width
        (it loses its partner), Top 5 Spending Categories, and Monthly Cash Flow last.
      - Follow the redesign's chart conventions (§11): ink shades `--chart-1`…`--chart-5`, and
        `ChartFrame` for the scroll reveal.

---

## 13. Feature notes

- **Transactions tab** (`organisms/transactionsTab`) — lists a month's transactions grouped by
  category with per-row category dropdowns; tracks pending edits in a `Map<transactionId, category>`;
  Save bulk-updates via `PUT /UpdateTransactionCategories`, Reset clears pending. Needs the
  transaction `id`, which flows through `ITransaction.id` and `convertReport()`. The dropdown
  options come from `GET /GetCategories`. A correction also rewrites the row's `type` (Income /
  Savings / Expense, derived from the new category) and recomputes the stored report totals, because
  the KPI tiles sum by `type` while the breakdown groups by `category`. A correction is written to
  that transaction row only — it is not remembered, so re-uploading the month discards it.
- **Budgets** (`organisms/budgetTab`) — per-category targets per month; "use previous budget" option;
  summary metrics. Persisted via `budget` + `budget_category`.
- **PDF reports** (`ReportEmailService.buildInsights` → `buildMonthlyInsights` → `PdfReportBuilder`
  + `ChartBuilder`) — the service loads up to 6 earlier reports (`getReportsBefore`), the month's
  budget and each month's pay days, works out each month's drawdown, and passes it all to
  `buildMonthlyInsights` in `shared/insights/reportMonthlyInsights.ts`. `buildReportPdf` draws the
  result on A4: header, up to 4 headlines (`buildHeadlines`), KPI tiles, spending by month, account
  balance (line chart + milestone table), where the money went, biggest changes (with the
  payments behind each increase), budget, recurring payments and income sources, then page
  footers. Charts are SVG strings from `buildChartSvg(config)` replayed as vector shapes by
  `svg-to-pdfkit`; the budget chart is split into charts of 15 categories so it never runs over a
  footer. Chart colours are the web's `--chart-*` scale, mirrored as `chart1`…`chart5` in `tokens.ts`;
  only budget bars use the income and expenses colours, as on the Budgets tab. Tables go through
  `drawTable`, which repeats the header row on each new page. Thresholds (R 500 + 15% for a
  category change, 5% for a recurring price change, row caps) are named constants at the top of `reportMonthlyInsights.ts`.
- **Report emails** (`ReportEmailService` + `EmailService`, scheduled by `ScheduledReportService`) —
  claims a `report_log` row, builds the PDF in memory, sends it via nodemailer's SES transport and discards it, then
  marks the row sent. The Report Overview's "Email this report" button sends the
  viewed month and only shows on months that have a report. The monthly opt-in lives in Settings.

```

```
