# MonieWay — Build Plan, Task Checklist and Design Guide

Companion to `PROJECT.md` (what we are building) and `PROMPTS.md` (how to build it with the IDE). This file is the working tracker: the plan, the checklist to tick off, and the design rules every screen must follow.

Scope: frontend only. HTML + Tailwind + vanilla JS (ES modules), one shared mock database, service layer in between.

---

## PART 1 — BUILD PLAN

### Strategy

1. **Foundation first.** Tokens, components, mock database, services, auth and RBAC are built before any module page. Everything else depends on them.
2. **One system, not separate apps.** Admin, Agent and Customer all read and write the same mock database through the same services and use the same design system.
3. **Settings-driven.** Rates, terms, packages, commission, rules, labels, branding and permissions come from Settings. Nothing business-related is hardcoded.
4. **RBAC everywhere.** Founder is Super Admin with all permissions. Other roles see the same app with fewer modules, menus, pages, buttons and actions. UI code only asks `can('permission')`.
5. **Vertical slices.** For each module: list page, detail page, create/edit flow, approvals and actions, then a permission pass.
6. **Commit after every prompt** so any step can be rolled back.

### Phases and order

| Phase | Name | Prompts | Depends on |
|-------|------|---------|-----------|
| 0 | Setup and tokens | 1 | — |
| 1 | Design system and components | 2 | 0 |
| 2 | Mock DB, seed, services | 3 | 0 |
| 3 | Auth, session, RBAC engine | 4 | 2 |
| 4 | Admin shell | 5 | 1, 3 |
| 5 | Admin modules | 6 to 15 | 4 |
| 6 | Settings (all groups, roles, staff) | 16A to 16E | 4 |
| 7 | Agent PWA | 17A to 17C | 3, 5 (collections), 6 |
| 8 | QR landing gate | 18 | 7 |
| 9 | Customer Portal | 19A, 19B | 3, 6 |
| 10 | Polish and QA | 20 | all |
| 11 | Backend handoff | 21 | all |

Tip: build Settings groups (16B, 16C) early enough that module pages read real settings. If a module needs a setting that does not exist yet, add it to the seed first, then build the UI for it later.

### Recommended working rhythm per prompt

1. Paste Prompt 0 (global context), then the task prompt.
2. Read the IDE's plan before it writes code.
3. Run the result, click through it, check the prompt's checklist.
4. Fix drift with: "Re-read PROJECT.md section 8 and PLAN_AND_DESIGN.md Part 3, fix every violation, list the fixes."
5. Commit.

---

## PART 2 — TASK CHECKLIST

### Phase 0 — Setup

- [ ] Project folder structure created per PROJECT.md 7.2
- [ ] npm initialised; Tailwind CLI, dayjs, chart.js, qrcode, html5-qrcode, lucide installed
- [ ] `dev` and `build` scripts working
- [ ] `tailwind.css` has all tokens (neutrals, accent, danger, radius, spacing, type)
- [ ] Tailwind theme maps tokens; all radius = `var(--radius)`
- [ ] Base HTML template for all pages
- [ ] `index.html` entry with demo persona chooser (Founder, Manager, Agent, Customer)

### Phase 1 — Design system

- [ ] Button variants (primary, secondary, ghost, danger) and sizes (sm, md)
- [ ] Input, select, searchable select, textarea, checkbox, radio, switch, date input
- [ ] Money input (naira formatting, stores number)
- [ ] File/photo input with preview
- [ ] Tabs, dropdown menu, breadcrumb, stepper
- [ ] Modal, drawer, confirm dialog, toast
- [ ] Stat card, key-value list
- [ ] Empty, loading and error states
- [ ] Chart wrapper (accent + gray only)
- [ ] QR block component
- [ ] DataTable (columns, search, sort, filters, pagination, row actions with permissions, bulk select, CSV export)
- [ ] `format.js` (money, dates, IDs, phone) and `ui.js` helpers
- [ ] `/dev/components.html` showing every component and state
- [ ] Uniformity review of the component page

### Phase 2 — Mock database and services

- [ ] `schema.js` with all collections and relations
- [ ] `db.js` (get, list with search/sort/filter/pagination, insert, update, remove, batch, reset)
- [ ] `seed.js` deterministic seed: settings, roles, permissions, staff, 5 agents, ~120 customers, ~170 booklets, batches, ~90 days collections, deposits with shortfalls, withdrawals, grant applications
- [ ] `store.js` event bus
- [ ] All services created with consistent signatures
- [ ] Business logic in services: maturity date, interest (per package x term), forfeiture, running balance, daily agent totals, missed days, grant eligibility, commission
- [ ] Audit log written on every write
- [ ] `services/README.md` listing function signatures
- [ ] Confirmed: no page code touches the DB directly

### Phase 3 — Auth and RBAC

- [ ] Staff login (email + password), agent login (phone + PIN), customer login (phone + PIN placeholder)
- [ ] Session persistence, logout, expiry page
- [ ] Permission catalogue (`module.resource.action`)
- [ ] Module registry for admin menus
- [ ] `can()`, `canAny()`, `canAll()` with wildcards
- [ ] `applyPermissions()` for `data-can` elements (hide or disable)
- [ ] `requirePermission()` route guard and no-access page
- [ ] Verified: Manager sees fewer modules than Founder

### Phase 4 — Admin shell

- [ ] Sidebar generated from registry filtered by permission
- [ ] Top bar: global search, notifications, user menu
- [ ] Page header pattern (title, breadcrumb, primary action)
- [ ] Responsive: collapsible on tablet, drawer on mobile
- [ ] Branding and accent loaded from settings at startup
- [ ] Shared `shell.js` used by every admin page

### Phase 5 — Admin modules

**Dashboard**
- [ ] Today at a glance
- [ ] Agent performance today
- [ ] Collections trend (30 days)
- [ ] Reconciliation status today
- [ ] Pending actions
- [ ] Savings portfolio (permission-gated)
- [ ] Company overview (Founder)
- [ ] Widgets individually permission-gated

**Customers**
- [ ] List with search, filters, row actions
- [ ] New customer form (all onboarding fields, duplicate phone check)
- [ ] Customer detail with tabs (Overview, Booklets, Transactions, Withdrawals, Documents, Activity)
- [ ] Reassign agent, deactivate, reset PIN

**Booklets and accounts**
- [ ] Booklet inventory
- [ ] Batch generation (prefix and format from settings)
- [ ] Batch assignment to agents and stock view
- [ ] Printable QR sheet (A4 print stylesheet)
- [ ] Booklet detail with calendar ledger and interest preview
- [ ] Add-booklet flow with package-specific fields

**Agents**
- [ ] List with today's totals and target progress
- [ ] Agent detail tabs (Overview, Customers, Collections, Deposits, Earnings, Activity)
- [ ] Add/edit agent, PIN reset, target, commission override
- [ ] Bulk reassign customers

**Collections**
- [ ] Ledger with filters and totals
- [ ] Daily view per agent
- [ ] Adjustment request queue with approve/decline
- [ ] Entry detail drawer
- [ ] Manual admin entry with mandatory reason

**Reconciliation**
- [ ] Daily board (system total vs deposit vs variance)
- [ ] Record deposit form
- [ ] Resolve variances (and debt tracking if enabled)
- [ ] History and unresolved summary
- [ ] Day lock and reopen

**Withdrawals**
- [ ] Queue and history
- [ ] Create request on behalf of customer with computed payable
- [ ] Manager review drawer: approve/decline
- [ ] Payout step with method and reference

**Grants**
- [ ] Policy summary
- [ ] Grant pool figures
- [ ] Eligible customers list
- [ ] Applications queue and decision
- [ ] Disbursement record

**Reports**
- [ ] Daily collection summary
- [ ] Agent performance
- [ ] Collections by package and term
- [ ] Deposits and variances
- [ ] Savings portfolio
- [ ] Upcoming maturities
- [ ] Interest liability estimate
- [ ] Withdrawals report
- [ ] Commission statement
- [ ] Grant pool and awards
- [ ] Customer growth
- [ ] CSV and print export on all

**Other**
- [ ] Notifications page and bell
- [ ] Issues tracker
- [ ] Audit log with before/after diff

### Phase 6 — Settings

- [ ] Settings shell with sub-navigation and per-group permissions
- [ ] General (company, contacts, formats, working days)
- [ ] Branding (logo, accent colour, live preview)
- [ ] Editable labels via `t()` helper
- [ ] Reset demo data (Super Admin)
- [ ] Savings terms
- [ ] Packages (with blank optional fields for undecided rules)
- [ ] Interest matrix (package x term, inherit default)
- [ ] Interest basis and early-withdrawal rule
- [ ] Live interest calculator
- [ ] Collection rules
- [ ] Reconciliation rules
- [ ] Withdrawal rules
- [ ] Continuity rules
- [ ] Commission model, tiers, overrides, simulator
- [ ] Grant policy and application form fields
- [ ] Roles list (Super Admin locked)
- [ ] Permission matrix editor
- [ ] Agent App and Customer Portal permission sets
- [ ] Staff users
- [ ] Preview as role mode
- [ ] Verified: every settings change shows up across admin, agent and customer

### Phase 7 — Agent PWA

- [ ] Manifest, icons, service worker
- [ ] Login with return path
- [ ] Home (target progress, visits, deposit status, sync count)
- [ ] Earnings card (permission-gated)
- [ ] Scan screen with camera and manual ID fallback
- [ ] Collection window (details, balance, last entries, amount, confirm, success)
- [ ] Duplicate-day warning
- [ ] Offline toggle and queued sync simulation
- [ ] Edit/reverse request flow
- [ ] New customer onboarding (multi-step) with booklet assignment
- [ ] My customers list
- [ ] Today view and end-of-day summary
- [ ] Record deposit (amount, reference, slip)
- [ ] History and profile (change PIN, install prompt)

### Phase 8 — QR gate

- [ ] Standalone/installed detection
- [ ] Installed + session: redirect to collection
- [ ] Installed + no session: login with return path
- [ ] Not installed: plain install page, no customer data
- [ ] Invalid ID: neutral message, no leakage

### Phase 9 — Customer Portal

- [ ] Login and forgot-PIN placeholder
- [ ] Dynamic dashboard (total plus card per booklet, empty state)
- [ ] Optional sections driven by settings
- [ ] Booklet detail with calendar ledger and early-withdrawal panel
- [ ] Withdrawal request and status history
- [ ] Grant eligibility and settings-generated application form
- [ ] Profile and change PIN
- [ ] Statements (print/export)
- [ ] Notifications

### Phase 10 — Polish and QA

- [ ] Design audit against Part 3
- [ ] Uniformity audit
- [ ] RBAC audit for every seeded role
- [ ] Hardcoded business values removed
- [ ] Responsive pass (375, 768, 1280)
- [ ] Accessibility pass
- [ ] Full daily-cycle walkthrough passes
- [ ] Settings change (interest rate) verified in all apps
- [ ] Dead code removed

### Phase 11 — Backend handoff

- [ ] API contract from services
- [ ] Data schema
- [ ] Server-side business rules list
- [ ] Offline sync proposal
- [ ] Auth, audit and file storage notes
- [ ] Security and compliance checklist
- [ ] Open questions list

### Deferred decisions (track here until the owner decides)

- [ ] Bank deposit recording method / integration
- [ ] Shortfall handling (flag vs agent debt)
- [ ] Target Save recalculation behaviour
- [ ] Business Float daily ceiling
- [ ] Group Save member limit and booklet structure
- [ ] Definition of "continuous saving"
- [ ] Interest basis and final per-package rates
- [ ] Withdrawal payout channel and fee
- [ ] Commission model details
- [ ] QR payload format (plain ID vs signed token)
- [ ] Agent login method and device policy
- [ ] Regulatory wording review

---

## PART 3 — COLOUR AND DESIGN GUIDE

### Proposed colour palette

One accent, a neutral scale, and a danger colour used only for errors and destructive actions.

| Token | Value | Use |
|-------|-------|-----|
| `--accent` | `#14532D` | Primary buttons, links, active nav item, focus ring, chart line |
| `--accent-hover` | `#0F3F22` | Hover and pressed state |
| `--accent-contrast` | `#FFFFFF` | Text on accent |
| `--bg` | `#FAFAF9` | Page background |
| `--surface` | `#FFFFFF` | Cards, tables, modals, inputs |
| `--surface-muted` | `#F5F5F4` | Table header, hover rows, disabled fields |
| `--border` | `#E5E5E5` | All borders and dividers |
| `--border-strong` | `#D4D4D4` | Input borders on hover |
| `--text` | `#171717` | Body and headings |
| `--text-muted` | `#6B7280` | Secondary text, labels, helper text |
| `--danger` | `#B42318` | Form errors, destructive buttons and text only |

Notes:
- The accent is deep, muted green: it suits a savings product and reads as trustworthy. It has strong contrast on white.
- Alternative if the brand prefers it: deep navy `#1E3A5F` (hover `#162C48`). Swap by changing `--accent` only.
- The accent is driven by Branding in Settings, so the founder can change it without code changes. Any custom accent must be dark enough for white text to pass contrast.
- Charts: accent for the main series, grays for comparison. No multicolour charts.
- Status colours are not used. Status is plain text.

### Core design rules

1. **Colour discipline.** Neutral scale plus one accent. Red only for errors and destructive actions (text or border, never a decorative fill). No multicolour dashboards.
2. **One small radius everywhere.** `4px` via `--radius`. No pills, no large rounded cards.
3. **Uniformity.** One spacing scale (4px base), one type scale, one border colour, one input height, one button height set, one table style, one card style. Every module looks like the same product.
4. **No unnecessary tags or badges.** Status is plain text. At most a small neutral outlined style where a label genuinely must stand out.
5. **No decoration.** No emojis, no gradients, no glassmorphism, no illustrations, no hero blobs, no shadow stacks, no animated gimmicks, no icon on every label.
6. **Borders over shadows.** 1px borders. Shadow only on popovers, dropdowns and modals.
7. **Typography.** One family (Inter or system UI), weights 400, 500, 600. Money in tables right-aligned with tabular numbers.
8. **Copy.** Short, plain, direct. No exclamation marks, no marketing tone inside the product.
9. **States.** Every list and page has consistent empty, loading and error states.
10. **Accessibility.** Visible focus ring in accent, labelled inputs, sufficient contrast, keyboard-operable modals and menus.

### Type scale

| Use | Size | Weight |
|-----|------|--------|
| Page title | 20px | 600 |
| Section title | 16px | 600 |
| Body | 14px | 400 |
| Table text | 13px to 14px | 400 |
| Label / helper | 12px to 13px | 500 / 400 |
| Large figure (stat) | 24px | 600 |

### Spacing and sizing

- Base unit 4px. Common steps: 4, 8, 12, 16, 24, 32.
- Page padding: 24px desktop, 16px mobile.
- Card padding: 16px to 20px.
- Input and select height: 36px desktop, 44px on mobile (Agent App and Customer Portal).
- Buttons: `sm` 32px, `md` 36px, mobile primary 44px.
- Sidebar width: 240px. Table row height: 40px to 44px.

### Component conventions

- **Buttons:** one primary per view. Secondary is bordered, ghost has no border. Destructive uses danger colour.
- **Tables:** sticky header on `--surface-muted`, 1px row dividers, no zebra stripes, row hover on `--surface-muted`, actions in a three-dot menu, money right-aligned.
- **Forms:** label above input, helper text below, error text in danger colour under the field, grouped in simple sections. No floating labels.
- **Cards:** white surface, 1px border, 4px radius, no shadow.
- **Modals and drawers:** shadow allowed; clear title, body, footer actions (primary on the right).
- **Navigation:** active item uses accent text and a thin left bar or subtle background. No coloured icons.
- **Progress bars:** thin (4px), grey track, accent fill.
- **Toasts:** neutral surface with a 1px border; danger text for errors only.
- **Empty states:** one sentence and, where useful, one action button. No illustrations.

### Mobile apps (Agent PWA and Customer Portal)

- Mobile-first, bottom navigation for the Agent App, simple top header for the Customer Portal.
- Minimum tap target 44px.
- Same tokens, same radius, same components as admin. They should feel like one brand.

### Do and don't

| Do | Don't |
|----|-------|
| Use accent only for actions and selection | Use accent as a decorative fill |
| Show status as plain text | Add coloured chips or pills |
| Use 1px borders to group content | Stack shadows or use gradients |
| Keep copy short and factual | Use emojis or exclamation marks |
| Reuse a shared component | Build a one-off style for one page |
| Drive labels, rates and colours from settings | Hardcode business values or colours |

### Design review checklist (run before closing every module)

- [ ] Only neutral colours plus the accent (and danger for errors/destructive)
- [ ] Every radius is the token (4px)
- [ ] No gradients, emojis, illustrations or decorative icons
- [ ] No coloured badges or chips; status is plain text
- [ ] Spacing, type sizes and heights follow the scales above
- [ ] Tables, forms, cards and buttons match the shared components
- [ ] Empty, loading and error states present and consistent
- [ ] Money right-aligned with tabular figures
- [ ] Focus visible and keyboard navigation works
- [ ] Looks right at 375, 768 and 1280 widths
- [ ] Buttons and menu items hidden or disabled correctly for lower-permission roles

---

## PART 4 — USEFUL REMINDERS

- **Pages call services, never the DB.** If a page reads the DB, move the logic into a service.
- **No role names in UI code.** Use `can('permission')` only.
- **No hardcoded business values.** Rates, terms, targets, fees and labels come from Settings.
- **Everything that changes data writes to the audit log.**
- **Changing Settings must visibly change behaviour** in admin, agent and customer interfaces.
- **When unsure about a business rule,** make it a setting with a sensible default and a blank/optional field with helper text, then log it under Deferred decisions above.
