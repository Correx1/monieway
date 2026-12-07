# MonieWay — Project Document

Asaba, Delta State · Frontend-first build (Phase 1)

This document is the single source of truth for the MonieWay frontend. It captures the business, the structure, the rules, the architecture and the design standards. Read it fully before building anything.

---

## 1. Overview

MonieWay is a daily savings collection business built the way people in Nigeria already save (ajo / esusu): a field agent comes to the customer's door, collects cash, signs and stamps the customer's booklet, and deposits the day's total into the company account. The customer can later log in to a website to see their running balance, term and maturity date. Customers who leave their savings long enough earn interest, and the longest-saving customers become eligible for a profit-funded Grant.

Core idea: digitise the trusted physical process (agent + booklet + stamp) without replacing it. The physical booklet remains the customer's proof; the app is the system of record.

### Current scope: Frontend only

- The developer (you) is building the full interface in the IDE: **HTML + Tailwind CSS + vanilla JavaScript**, plus a few small libraries where they clearly help.
- There is **no backend** yet. All data is **dummy data held in one shared mock database**, so every interface (admin, agent, customer) reads and writes the same data and the demo feels like one real system.
- The data layer is written behind a clean API-style service layer so a backend engineer can later replace it with real HTTP calls without touching UI code.
- Backend concerns (offline sync conflict handling, bank integrations, real auth, SMS) are explicitly **out of scope** for now, but the UI is designed to accommodate them.

### Phase 2 (later, not built now)

Customer-facing app for self-save and tracking, reducing reliance on daily agent visits.

---

## 2. Business structure

```
Founder / Head Office  (Super Admin)
  Sets rates, approves grants, owns the company account
        |
Manager (doubles as Supervisor)
  One person, all regions for now. Oversees agents, verifies deposits,
  approves withdrawals, resolves issues
        |
Agents 1..5
  Each with a daily target of NGN 150,000 - 200,000
```

Important: roles are **not hardcoded**. Founder is simply the Super Admin role holding every permission. Manager, Supervisor, Agent, Accountant and anything else are configurable roles (see RBAC, section 6). The business may later split Manager and Supervisor, add regions, or add staff without code changes.

---

## 3. The daily cycle

1. **New customer?** The agent onboards on the spot: assigns the next unused booklet ID, sets the savings term and package, and the customer keeps the booklet. Onboarding collects: full name, phone, address, ID, passport photo, next of kin, BVN/NIN.
2. **Agent scans the booklet QR.** This opens that customer's account in the Agent App. Requires the agent to be logged in.
3. **Agent visits the customer and collects cash.** Enters the amount in the collection window.
4. **Booklet signed/stamped.** Customer signs, agent stamps that day's row. Running total is updated by hand on the booklet and in the app.
5. **Agent totals the daily collection.** Target NGN 150,000 - 200,000 across all visits.
6. **Same-day deposit.** Agent deposits the full cash into the company bank account.
7. **App total vs deposit reconciled.** The system sums the day's scanned entries; the manager checks it matches the bank deposit.
8. **Website reflects balance.** Customer logs in and sees running savings, term and maturity date.

### QR scan gate

Scanning a booklet QR only opens a collection window if the Agent App is installed **and** the agent is logged in.

- No app installed: redirect to a plain download/install page. No customer data shown.
- App installed but not logged in: route to login, not the collection screen.
- Being logged in proves the agent is authorised, not the scan itself.

Frontend implementation note: the app is a **PWA**. A browser cannot reliably detect "installed", so the QR URL points to a landing route (`/q/{bookletId}`) that behaves as follows: if running as an installed PWA (display-mode standalone) and session valid, go to the collection screen; if installed but no session, go to login with a return path; otherwise show the install page with no customer data. Native app links can replace this later.

---

## 4. Product rules (all values are SETTINGS, not constants)

The owner is not certain about many business parameters. Therefore **every rate, limit, rule and label below is configurable in Settings** and seeded with the defaults shown. Nothing is hardcoded in UI logic.

### 4.1 Savings terms and interest

Default seed (editable, addable, removable in Settings):

| Term | Default interest |
|------|------------------|
| 3 months | Principal only, no interest |
| 6 months | 5% |
| 9 months | 7% |
| 12 months | 10% |

- Withdrawing before the term ends forfeits interest; principal only is paid out.
- **Interest depends on account type / package**, so the interest table is configured **per package** (a matrix of package x term). A package may override the default table or inherit it.
- Interest calculation method (on final principal at maturity vs running) is a setting; default is on final principal at maturity.
- Rationale for the no-interest 3 month tier: build trust and volume without promising a payout the business cannot yet fund; use real collection data to decide sustainable rates.

### 4.2 Savings packages (account types)

| Package | Type | Description |
|---------|------|-------------|
| Daily Basic | Core | Standard daily ajo-style collection. Any amount, any of the terms. |
| Target Save | Goal-based | Customer sets a goal (rent, school fees, equipment) with a deadline; daily amount is calculated to hit it. |
| Family/Group Save | Group | Multiple family or trade-group members save under one collection visit; individual tracking, shared agent visit. |
| Business Float | Trader-focused | Small daily float from the till, higher daily ceiling. |

Open parameters (placeholders in Settings, to be decided by the owner later):

- Target Save: whether the daily amount recalculates when days are missed, or stays fixed.
- Business Float: the daily ceiling value.
- Group Save: maximum members, and whether each member has their own booklet.

### 4.3 Customers, accounts and booklets

- A **customer** has one **account**. An account can hold **multiple booklets**.
- **One booklet = one savings plan** (one package, one term, one maturity date, its own balance).
- Booklets are pre-printed in batches with sequential IDs. The next unused ID is assigned at onboarding. The QR on each booklet encodes the booklet ID (the frontend treats it as an opaque code resolved by the data layer).
- Customer balance on the website is the sum of their booklets, with per-booklet detail.

### 4.4 Collections

- Entered by the agent in the collection window after scanning.
- An agent **can edit or reverse** an entry after submission, but **reversals/edits require manager approval** (request -> manager approves/declines). The original entry is never deleted; the ledger shows the correction.
- Missed days: tracked per booklet. Whether a missed day breaks "continuous saving" is a **setting** (see 4.7).

### 4.5 Reconciliation

- System sums the day's collection entries per agent automatically.
- Manager compares against the bank deposit. **How deposits are recorded (manual entry, slip upload, integration) is undecided.** Phase 1 UI supports manual entry (amount, reference, optional slip image) so the workflow can be demonstrated, and is structured so an integration can feed the same records later.
- Shortfall handling (flag only vs agent debt tracking) is a **setting**; default is flag only.

### 4.6 Withdrawals

- Customer or agent raises a request; the **Manager approves or declines**.
- Early withdrawal shows the forfeited interest clearly before approval.
- Payout channel (cash or transfer) and any fee are **settings**.

### 4.7 Continuity and missed days

Settings define: how many missed days count as a break, grace days, and whether a break resets eligibility for interest and the Grant.

### 4.8 Agent earnings

Agents earn on **commission**, which is the normal Nigerian ajo practice, but the model is a **setting** and can differ per agent or per role:

- Commission type: percentage of collections, flat per day, flat per new customer, tiered, or none (salary).
- Rates and tiers configurable; per-agent override allowed.
- Agents see their earnings and daily target progress in the Agent App if the permission allows.

### 4.9 The Grant (loyalty layer)

| Item | Rule |
|------|------|
| Funded by | A fixed % of company profit, set aside each cycle (setting) |
| Eligibility | Customer saved continuously for 6+ months (months and definition are settings) |
| Process | Customer applies -> founder reviews -> approves / declines |
| Use of funds | Entirely open; customer decides |

Purpose: turns the longest-saving customers into the strongest word of mouth without promising payouts before the business can sustain them. Keep a simple written policy (% of profit, review frequency, application form). Grant workflow IS in Phase 1 scope (frontend).

### 4.10 Branding and localisation

- Each tenant (the company) has branding in Settings: company name, logo, accent colour, contact details, receipt/footer text.
- English only for now; strings should be centralised so translation is possible later.
- Currency: Nigerian Naira, formatted consistently (`NGN` or the naira symbol, thousands separators, no decimals unless needed).

### 4.11 Regulatory note (outside this build)

Deposit-taking in Nigeria may involve CBN microfinance/cooperative licensing and NDPR data protection. Not a frontend task, but UI wording ("savings", "interest", "grant") should be centralised in config so it can be changed quickly if compliance requires.

---

## 5. Applications (surfaces)

There are **four surfaces**, one shared mock database, one shared design system.

### 5.1 Admin Portal (`/admin`)

One application serving Founder, Manager, Supervisor, Accountant and any custom staff role. **The Founder dashboard is the Super Admin: it contains every module.** Other roles see the **same application with fewer modules, menu items, pages, buttons and actions**, controlled entirely by RBAC. It is not separate dashboards.

Modules:

1. Dashboard (role-aware widgets)
2. Customers
3. Accounts and Booklets (including booklet inventory and QR generation/printing)
4. Agents
5. Collections
6. Reconciliation
7. Withdrawals
8. Grants
9. Reports
10. Notifications and Issues
11. Audit Log
12. Settings (the control centre for everything configurable)
13. Roles and Permissions, Staff users (inside Settings)

### 5.2 Agent App (`/agent`) — installable PWA, mobile-first

Screens: Login, Home (today's target progress, quick actions), Scan, Collection window, Customer lookup, New customer onboarding, Today's collections and totals, History, Deposit summary, Earnings (permission-based), Profile.
Offline support: collections are queued locally with a visible queue state and synced when online. In the frontend-only phase this is simulated with local storage plus a sync indicator; real conflict handling is the backend engineer's job.

### 5.3 QR Landing (`/q/:bookletId`)

Gate page implementing the scan rules in section 3. Never shows customer data. Variants: install page, redirect to login, redirect to collection.

### 5.4 Customer Portal (`/customer`)

Separate, simpler interface. Login, dashboard, booklet detail with ledger, withdrawal request, grant eligibility and application, profile, notifications. **It is dynamic**: what a customer sees is driven by their data and by Settings (their packages, number of booklets, terms, interest rates, maturity dates, whether grant applies, whether withdrawal requests are enabled, labels and branding). Nothing is assumed to be a fixed single-account layout.

---

## 6. RBAC (role-based access control)

Principles:

- Permissions are granular strings: `module.resource.action`, e.g. `collections.view`, `collections.reverse.approve`, `withdrawals.approve`, `settings.rates.edit`, `grants.decide`.
- Roles are named bundles of permissions, editable in Settings. Founder / Super Admin is locked to all permissions and cannot be edited down or deleted.
- The UI never checks role names. It only asks `can('permission')`.
- Enforcement points in the frontend:
  1. **Routes/pages:** unauthorised pages redirect to a clean "no access" state.
  2. **Navigation:** sidebar and menu items are generated from the module registry filtered by permission.
  3. **Elements:** buttons, tabs, table actions, form fields and widgets use a `data-can="permission"` attribute or a `can()` check; hidden if not allowed (or disabled where hiding would confuse).
  4. **Data scoping:** where relevant (e.g. a region/agent-scoped manager later), queries receive a scope from the session. Phase 1 uses a single scope but the hook exists.
- The Agent App and Customer Portal use the same RBAC engine with their own permission sets (e.g. agent may or may not see earnings, may or may not onboard customers).

Default seed roles: Super Admin (Founder), Manager (Supervisor), Accountant (read-focused finance), Agent, Customer.

---

## 7. Technical architecture (frontend)

### 7.1 Stack

- HTML5, Tailwind CSS (CLI build, not the CDN, for production-like output), vanilla JavaScript using **ES modules**.
- Multi-page structure with shared layout partials rendered by JS (header, sidebar, modals), so there is no build framework to maintain.
- Small libraries only where they clearly earn their place:
  - Charts: Chart.js (or a lightweight alternative)
  - QR generation: `qrcode` (or qrcode-generator)
  - QR scanning: `html5-qrcode` or `@zxing/browser`
  - Icons: Lucide (inline SVG)
  - Dates: dayjs
  - Optional: a tiny table helper for sorting/pagination is acceptable, but prefer an in-house `DataTable` module for uniformity.

### 7.2 Folder structure

```
/moniewayy
  /public
    manifest.webmanifest        (agent PWA)
    sw.js                       (service worker, agent PWA)
    /icons
  /src
    /css
      tailwind.css              (tokens as CSS variables + @layer components)
    /js
      /core
        config.js               (app constants, labels, currency, route map)
        router.js               (light page guard + redirects)
        session.js              (current user, login/logout)
        rbac.js                 (can(), applyPermissions(), module registry)
        store.js                (event bus + simple reactive helpers)
        format.js               (money, dates, ids)
        ui.js                   (toast, modal, confirm, drawer, empty state)
      /db
        schema.js               (collection definitions and relations)
        seed.js                 (deterministic dummy data generator)
        db.js                   (single mock DB persisted in localStorage, reset function)
      /services                 (the API layer; same signatures a real backend will have)
        auth.service.js
        customers.service.js
        accounts.service.js
        booklets.service.js
        collections.service.js
        agents.service.js
        reconciliation.service.js
        withdrawals.service.js
        grants.service.js
        settings.service.js
        reports.service.js
        audit.service.js
        notifications.service.js
      /components               (shared UI building blocks)
        data-table.js
        form-field.js
        stat-card.js
        modal.js
        drawer.js
        chart.js
        qr.js
        empty-state.js
        sidebar.js
        topbar.js
      /admin                    (page scripts per admin page)
      /agent
      /customer
  /admin        *.html
  /agent        *.html
  /customer     *.html
  /q            index.html
  index.html                    (entry/redirect + role chooser for demo)
```

Rules: pages import from `/core`, `/services` and `/components` only. **Pages never touch the DB directly; they only call services.** Services are the only layer that reads or writes `db.js`. This is the seam a backend replaces.

### 7.3 Mock database

- One database object with collections: `settings`, `roles`, `permissions`, `users` (staff), `agents`, `customers`, `accounts`, `booklets`, `bookletBatches`, `collections`, `collectionAdjustments`, `deposits`, `reconciliations`, `withdrawals`, `grants`, `grantApplications`, `notifications`, `auditLog`, `sessions`.
- Persisted in `localStorage` (one key), seeded on first load, with a visible "Reset demo data" action in Settings (Super Admin only).
- Seed produces realistic Asaba/Delta-flavoured Nigerian names, phone numbers, addresses, 5 agents, ~120 customers, ~170 booklets across all packages and terms, ~90 days of collection history, deposits with a few deliberate shortfalls, pending withdrawals, grant applications and an eligible-customers set.
- All writes go through services, which also write to `auditLog` and emit events so open pages update.
- Services return Promises with a small artificial delay and support pagination, search, sort and filter parameters, to match real API behaviour.

### 7.4 Core entities (summary)

- **Setting groups:** company, branding, terms, packages, interestMatrix, commission, collectionRules, withdrawalRules, continuityRules, grantPolicy, bookletNumbering, deposits.
- **Customer:** id, name, phone, address, idType/idNumber, bvn/nin, photo, nextOfKin, agentId, status, createdAt.
- **Account:** id, customerId, status. Holds many booklets.
- **Booklet:** id (printed), batchId, accountId, package, termMonths, startDate, maturityDate, dailyAmount or target, goal (Target Save), members (Group), balance, status (unused, active, matured, withdrawn, closed).
- **Collection:** id, bookletId, agentId, amount, date/time, status (posted, pending-adjustment, reversed), syncState.
- **Deposit and Reconciliation:** agentId, date, expectedTotal (sum of collections), depositedAmount, reference, slip, variance, status (matched, shortfall, excess, pending), resolution notes.
- **Withdrawal:** bookletId, type (matured, early), principal, interestEarned, interestForfeited, payable, status (pending, approved, declined, paid), decidedBy.
- **Grant policy / Application:** customerId, eligibilitySnapshot, requested purpose/amount, status, decision note.

---

## 8. Design system

The goal is a **clean, professional, restrained** interface. No visual noise.

### Hard rules

1. **Colour:** neutral scale (white, off-white, grays, near-black) plus **one accent colour** for primary actions, links and active states. The accent comes from a CSS variable so Branding in Settings can change it. Red is permitted **only** for form errors and destructive actions (text/border, never decorative fills). No multicolour dashboards, no rainbow charts: charts use accent plus grays.
2. **Border radius:** one small radius everywhere (`4px`, token `--radius`). No pill shapes, no large rounded cards. Avatars may be square or 4px.
3. **Uniformity:** one spacing scale (4px base), one type scale, one border colour, one input height, one button height set (sm, md), one table style, one card style. Every module uses the same components.
4. **No unnecessary tags or badges.** Status is shown as plain text, optionally with a small neutral dot or text weight, not coloured chips. Use at most one subtle neutral outlined style for the few places a status label truly needs to stand out.
5. **No decorative AI-slop:** no emojis, no gradients, no glassmorphism, no illustrations, no big hero blobs, no drop-shadow stacks, no animated gimmicks, no icon on every label. Icons only for navigation and clear actions. At most a 1px border; shadow only on popovers/modals.
6. **Typography:** one sans-serif family (Inter or system UI), limited weights (400, 500, 600), tight, readable sizes. Numbers in tables use tabular figures and right alignment.
7. **Density:** professional, compact tables, generous but consistent page padding, clear hierarchy through size and weight, not colour.
8. **Copy:** short, plain, direct. No exclamation marks, no marketing tone inside the product.
9. **States:** every list/page has a clean empty, loading (simple skeleton or text) and error state in the same style.
10. **Responsive:** Admin works on desktop and tablet and is usable on mobile; Agent App and Customer Portal are mobile-first.
11. **Accessibility:** visible focus, proper labels, sufficient contrast, keyboard-operable modals and menus.

### Core components

Button (primary, secondary, ghost, destructive), input, select, textarea, checkbox, radio, switch, date input, money input, search input, tabs, data table (sort, filter, pagination, row actions, bulk), stat card, modal, drawer, confirm dialog, toast, dropdown menu, breadcrumb, empty state, stepper, key-value list, simple chart, QR block, file/photo input.

---

## 9. Phased build plan (frontend)

| Phase | Deliverable |
|-------|-------------|
| 0 | Project setup, Tailwind, tokens, folder structure |
| 1 | Design system and shared components |
| 2 | Mock database, seed data, service layer |
| 3 | Auth, session, RBAC engine, module registry |
| 4 | Admin shell (layout, sidebar, topbar, guards) |
| 5 | Admin modules: Dashboard, Customers, Accounts and Booklets, Agents, Collections, Reconciliation, Withdrawals, Grants, Reports, Notifications, Audit |
| 6 | Settings (all groups), Roles and Permissions, Staff |
| 7 | Agent PWA (shell, login, scan, collect, onboarding, summary, offline queue) |
| 8 | QR landing gate |
| 9 | Customer portal (fully dynamic) |
| 10 | Polish: responsive, accessibility, empty/error states, consistency audit |
| 11 | Backend handoff: API contract derived from services, data schema, open questions |

Build order inside each module: list page -> detail page -> create/edit flow -> actions and approvals -> permissions pass.

---

## 10. Open questions (deferred, built as settings or placeholders)

1. Bank deposit recording method and any bank/Paystack/Flutterwave integration.
2. Shortfall handling: flag only vs agent debt.
3. Target Save: recalculation behaviour when days are missed.
4. Business Float daily ceiling.
5. Group Save: maximum members and booklet structure.
6. Exact definition of "continuous saving" for interest and the Grant.
7. Interest calculation basis and per-package rates.
8. Withdrawal payout channel and fees.
9. Regulatory requirements for the final product wording.
10. Agent commission model details.
11. QR payload format (plain booklet ID vs signed token): frontend treats it as opaque.
12. Agent login method and device policy: frontend uses phone + PIN as a placeholder behind the auth service.

---

## 11. Definition of done (frontend)

- Every module in section 5 exists, is navigable and works end to end against the mock DB.
- A change in Settings (rate, package, rule, permission, branding) visibly changes behaviour in admin, agent and customer interfaces.
- Changing a role's permissions changes menus, pages and buttons immediately.
- A full daily cycle can be demonstrated: onboard -> scan -> collect -> daily total -> deposit -> reconcile -> customer sees balance.
- The design rules in section 8 are met on every screen.
- Services expose a documented, backend-ready contract.
