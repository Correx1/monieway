# MonieWay Frontend

> Digital Ajo / Esusu daily savings, field-agent collections, reconciliation, interest, and profit-funded loyalty grant platform — built as a backend-ready Phase 1 frontend with a unified mock database.

MonieWay digitises Nigeria's trusted physical savings process (**field agent + physical booklet + stamp**) without replacing the booklet as customer proof. Customers, field agents, managers, accountants, and the Founder all operate against one shared client-side data store behind a clean REST-shaped service boundary (`/src/js/services/`).

---

## Table of Contents

1. [Product Overview](#1-product-overview)
2. [Tech Stack & Dependencies](#2-tech-stack--dependencies)
3. [Getting Started](#3-getting-started)
4. [Demo Accounts & Credentials](#4-demo-accounts--credentials)
5. [Application Surfaces & Complete Route Map](#5-application-surfaces--complete-route-map)
6. [Core Domain Modules & Business Workflows](#6-core-domain-modules--business-workflows)
7. [Project Directory Structure](#7-project-directory-structure)
8. [Shared UI Component Library](#8-shared-ui-component-library)
9. [Architecture: Mock DB, Services & Backend Handoff](#9-architecture-mock-db-services--backend-handoff)
10. [Design System, Theming & PWA](#10-design-system-theming--pwa)
11. [Additional Documentation](#11-additional-documentation)

---

## 1. Product Overview

MonieWay models a daily thrift (*ajo / esusu*) operation based in Asaba, Delta State:

1. **Pre-Printed Booklets & QR Codes:** Head office generates batches of pre-printed booklets (`MW-2026-XXXX`) with unique QR codes (`/q/<bookletId>`).
2. **Field Onboarding:** An agent assigns the next unused booklet ID on the spot, selects a savings package and term (`3`, `6`, `9`, or `12` months), captures KYC details (phone, address, ID type/number, masked BVN/NIN, passport photo, next of kin), and hands the booklet to the customer.
3. **Daily Collections:** On each visit, the agent scans the booklet QR (or selects the customer), enters cash collected, and updates both the booklet and the digital ledger. Edits and reversals are maker-checker governed via Manager approval.
4. **Same-Day Deposit Reconciliation:** Agents deposit daily totals into the company bank account; Managers reconcile app ledger totals against bank deposits, investigate variances/shortfalls, and lock completed operational days.
5. **Maturity, Interest & Withdrawals:** Savers accrue package × term interest upon maturity. Early withdrawals clearly calculate and deduct forfeited interest before payout approval.
6. **Profit-Funded Loyalty Grants:** Eligible savers meeting continuous saving rules apply through a multi-step proposal & itemised budget wizard, which Head Office underwrites across a 5-stage lifecycle.

---

## 2. Tech Stack & Dependencies

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| **Bundler & Dev Server** | `vite` `^8.4.1` | Multi-page HTML build, HMR dev server, QR gate URL rewrite |
| **Styling** | `tailwindcss` `^4.3.5` + `@tailwindcss/vite` | Utility classes, custom design tokens, dark mode variables |
| **Language** | Vanilla JavaScript (ES Modules) | Zero-framework modular architecture with client-side SPA shell routing |
| **Typography** | **Geist** (`400, 500, 600, 700`) | Crisp sans-serif UI typography with tabular financial numerals |
| **Icons** | `lucide` `^1.87.0` | Tree-shaken inline SVG icon system |
| **Charts** | `chart.js` `^4.6.2` | Overview analytics & dynamic report visualisations |
| **Dates** | `dayjs` `^1.11.23` | Calendar ledgers, continuity streak math, maturity dates, formatting |
| **QR Generation & Scanning** | `qrcode` `^1.5.4` + `html5-qrcode` `^2.3.8` | A4 printable QR sheets and live mobile camera QR scanning |
| **PWA** | `manifest.webmanifest` + `public/sw.js` | Standalone installability & offline shell assets |

---

## 3. Getting Started

### Prerequisites

- **Node.js** `18+` (LTS recommended) and **npm** `9+`.

### Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Start the Vite dev server (with /q/:bookletId QR gate middleware)
npm run dev

# 3. Build production multi-page bundle into dist/
npm run build

# 4. Preview the production build locally
npm run preview
```

### Resetting the Mock Database

All mock data is persisted in `localStorage` under the key `monieway_db_v1` (`src/js/db/db.js`). To reset back to a fresh seeded dataset at any time, run the following in your browser DevTools console and reload:

```js
localStorage.removeItem('monieway_db_v1');
location.reload();
```

---

## 4. Demo Accounts & Credentials

Every login page includes quick persona switching, and the root entry (`/` or `/?choose=1`) provides one-click access across all surfaces.

### Admin Portal Staff (`/admin/login.html`)

| Persona | Role | Email | Password |
| :--- | :--- | :--- | :--- |
| **Adaora Nwosu** | Founder (Super Admin — `['*']`) | `founder@monieway.ng` | `demo1234` |
| **Chukwudi Okafor** | Manager (Supervisor) | `manager@monieway.ng` | `demo1234` |
| **Ngozi Eze** | Accountant | `accountant@monieway.ng` | `demo1234` |

### Field Agents (`/agent/login.html`)

| Agent | Zone | Phone | Default PIN |
| :--- | :--- | :--- | :--- |
| **Chinedu Eze** | Cable Point & Ogbeogonogo | `08031000001` | `1234` |
| **Blessing Okoro** | Okpanam Road & Bonsaac | `08031000002` | `1234` |
| **Ibrahim Musa** | Summit Road & Core Area | `08031000003` | `1234` |
| **Grace Nwankwo** | DBS Junction & Anwai | `08031000004` | `1234` |
| **Kelechi Obi** | Nnebisi Road & West End | `08031000005` | `1234` |

### Customers (`/customer/login.html`)

- Log in with any seeded customer phone number (listed in **Admin → Customers**) and PIN **`1234`**, or launch directly from the **Customer** persona card on `/`.

---

## 5. Application Surfaces & Complete Route Map

`vite.config.js` automatically collects every `.html` entry across `admin/`, `agent/`, `customer/`, `q/`, and `dev/`, and configures custom rewrite rules for `/q/<bookletId>`.

### Shared & Utility Routes

| Route | Purpose |
| :--- | :--- |
| `/` (`index.html`) | Unified Auth Gateway & Demo Persona Switcher (`/?choose=1`) |
| `/q/:bookletId` (`q/index.html`) | QR Security Gate (routes installed/logged-in agents to collect, otherwise install prompt) |
| `/no-access.html` | RBAC permission denial screen |
| `/session-expired.html` | Expired/revoked session screen |

### Admin Portal (`/admin/*`)

Wrapped in a persistent SPA shell (`src/js/admin/shell.js`) with a deep charcoal sidebar, sticky topbar, global `⌘K` / `Ctrl+K` command search, real-time unread notifications popover, and zero-flash skeleton navigation:

| Route | Module | Description |
| :--- | :--- | :--- |
| `/admin/login.html` | Auth | Staff email/password login |
| `/admin/dashboard.html` | Dashboard | Executive KPIs, collections & reconciliation trends, pending approvals, activity feed |
| `/admin/customers/index.html` | Customers | Searchable directory, agent/status/package filters, bulk agent reassignment, CSV export |
| `/admin/customers/new.html` | Onboarding | Full customer & initial booklet creation with KYC upload |
| `/admin/customers/detail.html?id=` | Customer Profile | Hero summary, multi-booklet tabs, calendar ledger, withdrawals, grants, audit trail, inline edit |
| `/admin/booklets/index.html` | Booklets | Booklet inventory, filters, maturity marking, print QR launch |
| `/admin/booklets/detail.html?id=` | Booklet Detail | Running balance, interest preview, calendar grid & daily ledger |
| `/admin/booklets/batches.html` | Batches & Stock | Batch generation (1–500 sequential booklets), head-office vs agent stock, batch assignment |
| `/admin/booklets/print.html` | Print QR | A4 printable multi-QR sticker sheets (`qrcode` library) |
| `/admin/agents/index.html` | Agents | Agent performance table, targets, 7-day average, deposit status, create/edit modals |
| `/admin/agents/detail.html?id=` | Agent Profile | Hero KPIs, 2-column territory/target breakdown, assigned customers, daily collections, variances, earnings calculator, audit trail |
| `/admin/collections.html` | Collections | Master ledger with date range totals, daily agent grouping, manual entry, adjustment request approval queue |
| `/admin/reconciliation.html` | Reconciliation | Daily cash vs bank deposit matching, slip upload/inspection, variance resolution, day locking |
| `/admin/withdrawals.html` | Withdrawals | Matured & early withdrawal queue, forfeited interest warnings, approval & payout reference recording |
| `/admin/grants.html` | Grants | Grant policy bar, pool utilization KPIs, pipeline stage filter strip, eligible customers, cycle & pool overview |
| `/admin/grants.html?id=` | Grant Workbench | Dedicated full-page 5-stage underwriting workbench (Verification switches, 100-pt Committee Scorecard, Disbursement, Impact Check-In) |
| `/admin/reports.html` | Reports | 11 interactive reports with filters, Chart.js graphs, summary metrics, and CSV export |
| `/admin/notifications.html` | Notifications | Full notification center with category filters, date range, click-to-open & mark-all-read |
| `/admin/issues.html` | Issues | Open/resolved operational alerts & shortfall escalation tracking |
| `/admin/audit.html` | Audit Log | Immutable action log with actor/entity/date filters and before/after JSON diff drawer |
| `/admin/settings.html` | Settings | 13 configurable settings modules including dynamic RBAC matrix and Staff management |

### Field Agent PWA (`/agent/*`)

Mobile-first persistent shell (`src/js/agent/shell.js`) tailored for field agents with bottom navigation, online/offline mode banner, and queued sync:

| Route | Description |
| :--- | :--- |
| `/agent/login.html` | Phone + 4-digit PIN authentication with device ID stub |
| `/agent/index.html` | Home dashboard: today's collection vs target progress bar, quick scan CTA, recent collections |
| `/agent/scan.html` | Live camera QR scanner (`html5-qrcode`) + manual booklet ID fallback |
| `/agent/collect.html` | Fast cash collection entry, offline queue support, today's duplicate guard, edit/reversal request trigger |
| `/agent/customers.html` | Agent-scoped customer portfolio search |
| `/agent/customer-detail.html?id=` | Customer summary, booklets, quick collect, adjustment modal trigger |
| `/agent/onboard.html` | On-spot customer onboarding using next unused booklet in agent stock |
| `/agent/today.html` | Day's collection tally, customer visit breakdown, pending sync queue & deposit readiness |
| `/agent/profile.html` | Agent details, live commission earnings breakdown, PIN change, offline simulation toggle |

### Customer Portal (`/customer/*`)

Self-service web portal (`src/js/customer/shell.js`) dynamically tailored by `customer_portal.*` permissions and live settings:

| Route | Description |
| :--- | :--- |
| `/customer/login.html` | Customer phone + PIN login |
| `/customer/index.html` | SPA dashboard: savings KPIs, booklet cards, withdrawal requests, 4-step technical grant wizard, notifications |
| `/customer/booklet.html?id=` | Single booklet calendar view, accrued vs maturity interest projection, transaction history |
| `/customer/statement.html` | Printable account & booklet savings statement |

---

## 6. Core Domain Modules & Business Workflows

### Customers, Accounts & Multi-Booklet Model
- **1 Customer → 1 Account → N Booklets:** Each booklet tracks its own independent package, term (`3/6/9/12` months), start/maturity dates, running balance, and daily calendar ledger.
- **KYC Privacy:** Sensitive identifiers like BVN/NIN are masked on display and in audit snapshots (`12345678901` → `*******8901`).

### Booklets, Batches & QR Sheets
- Generating a batch mints sequential booklet IDs honoring `bookletNumbering` settings (`MW-YYYY-NNNN`) and optionally assigns the entire stock batch to an agent.
- Printable sheets at `/admin/booklets/print.html` render crisp QR matrices encoding `/q/<bookletId>` for thermal/A4 sticker printing.

### Collections & Maker-Checker Adjustments
- Normal field entries are **append-only** and stamped as `posted` (or `queued` when offline).
- Modifying or reversing an entry creates a `collectionAdjustments` record (`edit` or `reversal`) requiring a reason and `collections.reverse.approve` authorization before modifying balances.

### Reconciliation & Day Locking
- Compares sum of posted collections per agent/day against recorded bank deposits (`collections` vs `deposits`).
- Supports `matched` (Settled), `shortfall`, `excess` (Surplus), and `pending`, with variance resolution notes, slip upload, and day-locking (`closedDays`) to freeze historical dates from further edits.

### Withdrawals & Continuity Rules
- Evaluates `calculateContinuity(booklet, collections, settings)` against configurable missed-day thresholds and grace rules.
- **Matured withdrawals** pay principal + configured package/term interest. **Early withdrawals** display a prominent forfeiture banner (`interestForfeited`) and pay net principal minus any withdrawal fee configured in Settings.

### Multi-Stage Profit-Funded Grants Module
Grants implement a complete **5-stage underwriting & disbursement lifecycle**:
1. **Submitted (`pending`):** Customer applies via a **4-step Technical Proposal Wizard** (`Proposal` → `Budget` → `Payout & docs` → `Review & submit`) with category, deployment window (`30/60/90` days), itemised NGN budget lines, bank/branch payout details, and supporting quote/invoice upload.
2. **Verification (`screening`):** Reviewer runs a 5-point field & document verification checklist (booklet continuity, active business premises sighted, identity & payout details, itemised budget reasonableness, optional agent endorsement).
3. **Committee Review (`committee_review`):** Appraiser scores the proposal out of **100 points** across 4 weighted criteria (`Saving consistency /35`, `Tenure & balance volume /25`, `Viability & impact /25`, `Field endorsement /15`) to compute a risk band (`Strong` / `Moderate` / `Weak`) and set the approved award against live remaining pool headroom.
4. **Approved (`approved`):** Awaiting finance payout release via Bank Transfer or Branch Cash Pickup with required payment reference.
5. **Disbursed (`disbursed`):** Disbursement receipt recorded against the active cycle pool (`grants`), unlocking post-disbursement **Impact Check-In** field verification logging.
*(Applications may also be **Declined** at Stages 1–3 with a mandatory decision rationale, and all events are preserved in `stageHistory` and `auditLog`.)*

### 11 Built-In Financial & Operational Reports (`/admin/reports.html`)
1. **Daily Collections** (`daily_collections`)
2. **Agent Performance** (`agent_performance`)
3. **Package & Term Breakdown** (`package_term`)
4. **Deposits & Variances** (`deposits_variances`)
5. **Savings Portfolio** (`savings_portfolio`)
6. **Upcoming Maturities** (`upcoming_maturities`)
7. **Interest Liability** (`interest_liability`)
8. **Withdrawals** (`withdrawals`)
9. **Commission Statement** (`commission_statement`)
10. **Grant Pool & Awards** (`grant_pool`)
11. **Customer Growth** (`customer_growth`)

### Dynamic Settings & RBAC Matrix (`/admin/settings.html`)
- **13 UI Settings Sections** (`general`, `branding`, `rates`, `commission`, `rules`, `grants`, `labels`, `roles`, `staff`, etc.) backed by 14 `settings` groups.
- **Zero Hardcoded Business Constants:** Terms, packages, interest matrix (`package × term`), commission models (`percentage`, `flat_per_day`, `flat_per_customer`, `tiered`, `salary`, `none`), reconciliation rules, continuity rules, withdrawal rules, grant policy, and custom vocabulary labels (`Agent`, `Booklet`, `Collection`, `Grant`, `Interest`) are all editable in Settings.
- **Role-Based Access Control (RBAC):** Grouped permission toggle matrix (`Founder` locked as `['*']`, plus configurable `Manager`, `Accountant`, `Agent`, `Customer`, and custom duplicated roles). UI elements declaratively check `data-can="<perm>"` and `can(perm, session)`.
- **Staff Directory:** Create/edit staff with avatar previews, `staffCode` (`MW-STF-XXX`), department/branch metadata, immutable email enforcement (`EMAIL_IMMUTABLE`), password resets, suspension/reactivation, and active session revocation.

---

## 7. Project Directory Structure

```text
monieway-frontend/
├── index.html                  # Auth gateway & demo account selector
├── no-access.html              # 403 / RBAC restricted notice
├── session-expired.html        # Session timeout / revoked notice
├── package.json                # Dependencies & Vite scripts
├── vite.config.js              # Multi-page entry collector + /q/:id rewrite
├── Doc/
│   ├── PROJECT.md              # Product requirements & domain specification
│   └── BACKEND_HANDOFF.md      # REST API contract (/api/v1), schema & sync spec
├── public/
│   ├── manifest.webmanifest    # PWA manifest
│   ├── sw.js                   # Service worker
│   ├── logo.png                # Brand mark assets
│   └── icons/                  # App icons (SVG, 192px, 512px)
├── admin/                      # Admin Portal HTML entry pages
├── agent/                      # Field Agent PWA HTML entry pages
├── customer/                   # Customer Portal HTML entry pages
├── q/                          # QR scan security landing page
├── dev/                        # Internal UI component showcase
└── src/
    ├── css/
    │   └── tailwind.css        # Design tokens, Geist font, dark mode, badges, shell chrome
    └── js/
        ├── core/               # Config, branding, RBAC, session, store, theme, format, UI helpers
        ├── db/                 # Schema definitions, seeded mock DB generator, localStorage adapter
        ├── services/           # 13 REST-shaped domain services + pure financial calculators
        ├── components/         # Reusable vanilla JS UI primitives
        ├── admin/              # Admin modules, 11 reports, 13 settings panels & SPA shell
        ├── agent/              # Agent PWA modules, QR scanner, offline queue & shell
        ├── customer/           # Customer Portal dashboard, booklet calendar, statements & shell
        ├── q/                  # QR security gate resolver
        └── dev/                # Component kitchen-sink gallery
```

---

## 8. Shared UI Component Library (`src/js/components/`)

MonieWay renders 100% of its interactive UI through lightweight, accessible vanilla JS primitives:

| Component | File | Key Capabilities |
| :--- | :--- | :--- |
| **DataTable** | `data-table.js` | Server-style pagination, debounced search, multi-filter selects, sortable columns, row/bulk RBAC gating, automatic single-action button vs `Action ▾` dropdown for 2+ actions, semantic badges, CSV export |
| **Sidebar** | `sidebar.js` | Permanently dark `#09090B` collapsible desktop rail (`264px` / `68px`) + mobile drawer, RBAC-grouped links, pinned dark-mode toggle switch, user footer menu |
| **Topbar** | `topbar.js` | Deep charcoal header, `⌘K` / `Ctrl+K` global command palette search, unread bell + mobile viewport-clamped notifications popover |
| **Modal & Confirm** | `modal.js`, `confirm-dialog.js` | Focus-trapped dialogs (`sm/md/lg/xl`), Escape dismiss, Promise-based confirmations |
| **Drawer** | `drawer.js` | Slide-over detail inspection & timeline drawers |
| **Form Controls** | `form-field.js` | Naira currency formatter (`renderMoneyInput`), searchable combobox, date inputs, switches, checkboxes, file uploaders with size checks |
| **Stepper, Tabs & Cards** | `stepper.js`, `tabs.js`, `stat-card.js`, `kv-list.js` | Multi-step wizards, keyboard-navigable RBAC tabs, KPI cards with icons & progress bars, key-value summaries |
| **Charts & QR** | `chart.js`, `qr.js`, `toast.js` | Chart.js wrappers, QR canvas/SVG generators, non-intrusive toast notifications |

---

## 9. Architecture: Mock DB, Services & Backend Handoff

All pages communicate strictly with `src/js/services/*` — **never directly with `localStorage` or `db.js`**.

1. **Mock Database (`src/js/db/`):**
   - `schema.js` defines 18 relational-style collections (`meta`, `settings`, `roles`, `users`, `agents`, `customers`, `accounts`, `bookletBatches`, `booklets`, `collections`, `collectionAdjustments`, `deposits`, `reconciliations`, `closedDays`, `withdrawals`, `grants`, `grantApplications`, `notifications`, `auditLog`, `sessions`).
   - `db.js` provides `get`, `getAll`, `query`, `insert`, `update`, `remove`, and atomic `batch(...)` helpers with simulated async latency (`delay()`).
2. **Service Layer (`src/js/services/`):**
   - Contains 13 domain services (`auth`, `settings`, `customers`, `accounts`, `booklets`, `collections`, `agents`, `reconciliation`, `withdrawals`, `grants`, `reports`, `audit`, `notifications`) plus `calculations.js` for interest, commission, continuity, and grant eligibility formulas.
   - Publishes reactive domain events (`collections:updated`, `grants:updated`, `withdrawals:updated`, `notifications:updated`, etc.) via `core/store.js` and writes structured before/after diffs to `auditLog`.
3. **Backend Migration Path:**
   - Replace individual `src/js/services/*.js` implementations with `fetch('/api/v1/...')` calls matching the exact contracts in [Doc/BACKEND_HANDOFF.md](./Doc/BACKEND_HANDOFF.md). Zero changes to page modules or UI components are required.

---

## 10. Design System, Theming & PWA

- **Typography:** `'Geist'` across prose and UI, with `tabular-nums` on every monetary figure, ledger row, and count.
- **Theme Tokens (`src/css/tailwind.css`):**
  - Default Accent `#14532D` (live-overridable from **Settings → Branding** via CSS `--accent` variables).
  - Light mode surfaces (`#FAFAF9` background, `#FFFFFF` cards) and full Dark mode (`#0D0D0F` background, `#141417` cards) toggled cleanly from the sidebar footer.
  - Deep charcoal shell chrome (`#09090B`) for sidebar and topbar across both themes.
  - Subtle `4px` near-invisible scrollbars and clean square-radius (`6px`) status badges without leading dot clutter.
- **PWA & Offline Support:**
  - Configured via `public/manifest.webmanifest` and `public/sw.js` with `display: standalone` detection in `src/js/q/gate.js` and simulated offline collection queueing (`syncQueued`) inside the Agent App.

---

## 11. Additional Documentation

- **[Project Specification (`Doc/PROJECT.md`)](./Doc/PROJECT.md)** — Full business rules, daily operational cycle, product parameters, and RBAC matrix design.
- **[Backend Handoff Specification (`Doc/BACKEND_HANDOFF.md`)](./Doc/BACKEND_HANDOFF.md)** — Complete `/api/v1` REST contract, PostgreSQL-ready relational schema, server-enforced invariants, offline idempotency protocol, and storage/audit requirements.


### VERCEL FRONTEND URL

https://monieway.vercel.app/

