# MonieWay Backend Handoff Specification

This document defines the backend API contract, relational schema, server-enforced business rules, offline synchronization protocol, authentication/RBAC/audit/storage architecture, and security/compliance requirements derived directly from the MonieWay frontend service layer (`monieway-frontend/src/js/services/`) and mock database (`monieway-frontend/src/js/db/`).

---

## 1. REST API Contract (`/api/v1`)

### Shared Conventions

- **Base URL:** `/api/v1` (JSON request/response; `Content-Type: application/json`).
- **Authentication:** `Authorization: Bearer <token>` (or `HttpOnly; SameSite=Lax; Secure` session cookie). Every authenticated endpoint validates both the `surface` (`admin | agent | customer`) and the required permission key.
- **Currency & Dates:** Monetary amounts are Naira (`NGN`); dates use ISO-8601 `YYYY-MM-DD`, timestamps use ISO-8601 UTC `YYYY-MM-DDTHH:mm:ss.sssZ` (`Africa/Lagos` operational day).
- **Standard Pagination Query Params (`PaginatedQuery`):**
  `?search=<string>&filters[<field>]=<value>&sortBy=<field>&sortDir=asc|desc&page=1&pageSize=20`
  *(In the frontend mock DB, `pageSize=0` or `Infinity` returns all rows; in production, cap `pageSize` at `200` and use cursor/keyset pagination or CSV export endpoints for large reports.)*
- **Standard Paginated Response (`Paginated<T>`):**
  ```json
  {
    "items": [],
    "total": 120,
    "page": 1,
    "pageSize": 20
  }
  ```
- **Standard Error Envelope:**
  ```json
  {
    "error": {
      "code": "VALIDATION_ERROR",
      "message": "Human-readable error explanation.",
      "status": 400,
      "details": {}
    }
  }
  ```
- **Observed Service Error Codes:**
  - `400`: `BAD_REQUEST`, `VALIDATION_ERROR`, `INVALID_PASSWORD`, `INVALID_PIN`, `NOT_ELIGIBLE`, `EMAIL_IMMUTABLE`
  - `401`: `INVALID_CREDENTIALS`, `UNAUTHORIZED`
  - `403`: `FORBIDDEN`, `ACCOUNT_INACTIVE`, `ACCOUNT_SUSPENDED`, `LOCKED_ROLE`
  - `404`: `NOT_FOUND`, `ROLE_NOT_FOUND`
  - `409`: `DUPLICATE`, `DUPLICATE_PHONE`, `ROLE_IN_USE`, `SELF_DEACTIVATE`, `SELF_DELETE`, `BOOKLET_UNAVAILABLE`, `INVALID_STATE`, `WINDOW_EXPIRED`, `LOCKED`, `DAY_LOCKED`
- **Dev/Staging-Only Operations:** `authService.loginAsDemo` and `settingsService.resetDemoData` exist exclusively for local/staging demos and **must not** be enabled in production. (`settings.demo.reset` and the Demo Data Settings UI menu have been removed from the Admin Portal and `PERMISSION_CATALOGUE`.)

---

### 1.1 Auth, Roles & Staff (`auth.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `loginStaff` | `POST /auth/staff/login` | `{ email, password }` | `Session` (`userId, surface, name, email, roleId, roleName, role, permissions, scope, expiresAt`) | Public (Rate-limited) |
| `loginAgent` | `POST /auth/agent/login` | `{ phone, pin \| password, deviceId? }` | `Session` | Public (Rate-limited) |
| `loginCustomer` | `POST /auth/customer/login` | `{ phone, pin \| password }` | `Session` | Public (Rate-limited) |
| `loginAsDemo` | `POST /auth/demo-login` *(non-prod only)* | `{ persona }` (`founder\|manager\|accountant\|agent\|customer`) | `Session` | Dev/Staging only |
| `getCurrentSession` | `GET /auth/session` | Auth header/cookie | `Session` (rehydrated with live role permissions) | Authenticated |
| `logout` | `POST /auth/logout` | Auth header/cookie | `{ ok: true }` | Authenticated |
| `changePassword` | `POST /auth/password` | `{ userId?, currentPassword, newPassword }` | `{ ok: true }` | Authenticated staff |
| `changePin` | `POST /auth/pin` | `{ entityType: 'agent'\|'customer', id?, currentPin, newPin }` | `{ ok: true }` | Authenticated (`agent`/`customer`) |
| `listPermissions` | `GET /rbac/permissions` | — | `Permission[]` (`key, module, moduleLabel, action, label`) | `settings.roles.view` |
| `listRoles` | `GET /rbac/roles` | — | `Role[]` (`id, name, description, locked, permissions`) | `settings.roles.view` |
| `getRole` | `GET /rbac/roles/:roleId` | Path `roleId` | `Role` | `settings.roles.view` |
| `createRole` | `POST /rbac/roles` | `{ name, description?, permissions? }` | `Role` (`201`) | `settings.roles.manage` |
| `duplicateRole` | `POST /rbac/roles/:roleId/duplicate` | `{ newName? }` | `Role` (`201`) | `settings.roles.manage` |
| `updateRole` | `PATCH /rbac/roles/:roleId` | `{ name?, description?, permissions? }` *(403 `LOCKED_ROLE` if `locked`)* | `Role` | `settings.roles.manage` |
| `deleteRole` | `DELETE /rbac/roles/:roleId` | Path `roleId` *(403 `LOCKED_ROLE`, 409 `ROLE_IN_USE`)* | `{ ok: true }` | `settings.roles.manage` |
| `listStaff` | `GET /staff` | `PaginatedQuery` (`filters.status, filters.roleId`) | `Paginated<StaffUser>` *(password hash omitted)* | `settings.staff.view` or any granular `settings.staff.*` |
| `createStaff` | `POST /staff` | `{ name, email, phone?, roleId, password, avatarUrl?, staffCode?, jobTitle?, department?, branch?, address?, emergencyContact?, notes? }` *(auto-generates `staffCode` e.g. `MW-STF-004` if omitted)* | `StaffUser` (`201`) | `settings.staff.create` or `settings.staff.manage` |
| `updateStaff` | `PATCH /staff/:userId` | `{ name?, phone?, roleId?, avatarUrl?, staffCode?, jobTitle?, department?, branch?, address?, emergencyContact?, notes? }` *(email is immutable; `400 EMAIL_IMMUTABLE` if changed)* | `StaffUser` | `settings.staff.edit` or `settings.staff.manage` |
| `resetStaffPassword` | `POST /staff/:userId/reset-password` | `{ newPassword }` | `{ ok: true }` | `settings.staff.password.reset` or `settings.staff.manage` |
| `setStaffStatus` | `PATCH /staff/:userId/status` | `{ status: 'active'\|'suspended'\|'inactive', reason? }` *(409 `SELF_DEACTIVATE` on self; revokes active sessions on `suspended`/`inactive`)* | `StaffUser` | `settings.staff.suspend` / `settings.staff.deactivate` / `settings.staff.manage` |
| `revokeStaffSessions` | `POST /staff/:userId/sessions/revoke` | Path `userId` | `{ revokedCount: number }` | `settings.staff.sessions.revoke` or `settings.staff.manage` |
| `deleteStaff` | `DELETE /staff/:userId` | Path `userId` *(409 `SELF_DELETE` on self; revokes active sessions)* | `{ ok: true }` | `settings.staff.delete` or `settings.staff.manage` |

---

### 1.2 Settings & Evaluators (`settings.service.js`)

Settings group keys: `company`, `branding`, `terms`, `packages`, `interestMatrix`, `commission`, `collectionRules`, `reconciliationRules`, `deposits`, `withdrawalRules`, `continuityRules`, `grantPolicy`, `bookletNumbering`, `labels`.

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `getAll` | `GET /settings` | — | `Record<string, any>` (key -> value map) | Authenticated *(public subset for `branding`/`labels` on login/QR)* |
| `getAllWithMeta` | `GET /settings/meta` | — | `Record<string, { key, value, updatedBy, updatedAt }>` | `settings.view` |
| `getGroup` | `GET /settings/:key` | Path `key` | Group `value` | `settings.view` or `settings.<group>.view` *(non-sensitive groups readable by Agent/Customer apps)* |
| `getGroupWithMeta` | `GET /settings/:key/meta` | Path `key` | `{ key, value, updatedBy, updatedAt }` | `settings.<group>.view` |
| `updateGroup` | `PUT /settings/:key` | Path `key`, body `{ value }` | Updated group `value` | `settings.<group>.edit` *(granularity mapped to module, e.g. `settings.rates.edit`)* |
| `getLabel` | `GET /settings/labels/:labelKey` | Path `labelKey`, `?fallback=` | `{ key, value }` | Public / Authenticated |
| `getEffectiveInterestRate` | `GET /settings/interest-rate` | `?packageId=&termMonths=` | `{ packageId, termMonths, ratePercent }` | Authenticated |
| `simulateInterest` | `POST /settings/simulate-interest` | `{ dailyAmount?, principal?, packageId, termMonths, isMatured?, previewSettings? }` | `{ principal, projectedPrincipal, ratePercent, interestEarned, interestForfeited, fee, payable, isMatured, maturityDate, continuity }` | Authenticated (`settings.rates.view` / onboarding preview) |
| `simulateCommission` | `POST /settings/simulate-commission` | `{ agentId, fromDate?, toDate?, previewCommission? }` | `CommissionBreakdown` (`model, ruleSource, grossCollections, activeDays, newCustomersCount, commissionAmount, breakdown`) | `settings.commission.view` |
| `resetDemoData` | `POST /settings/demo-reset` *(non-prod CLI/internal only; removed from Admin UI & RBAC)* | — | `DbMeta` | Internal / non-prod only |

---

### 1.3 Customers (`customers.service.js`) & Accounts (`accounts.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `customersService.list` | `GET /customers` | `PaginatedQuery` (`filters.agentId, filters.status`) | `Paginated<CustomerListItem>` *(includes `bookletCount`, `totalBalance`, `agentName`)* | `customers.view` *(agent-scoped on Agent PWA)* |
| `customersService.getById` | `GET /customers/:id` | Path `id` | `CustomerDetail` *(masked `bvnNin`, account, booklets, summary)* | `customers.view` or self (`customerId === session.userId`) |
| `customersService.findByPhone` | `GET /customers/lookup` | `?phone=` | `Customer \| null` | `customers.create` / `agent_app.onboard` |
| `customersService.create` | `POST /customers` | `{ name, phone, pin?, address?, idType?, idNumber?, bvnNin?, photoUrl?, nextOfKin?, agentId?, initialBooklet? }` | `{ customer, account, booklet }` (`201`) | `customers.create` or `agent_app.onboard` |
| `customersService.update` | `PATCH /customers/:id` | `{ name?, phone?, address?, idType?, idNumber?, bvnNin?, photoUrl?, nextOfKin?, agentId? }` | `Customer` | `customers.edit` |
| `customersService.reassignAgent` | `POST /customers/:id/reassign` | `{ agentId }` | `Customer` | `customers.reassign` |
| `customersService.bulkReassignAgent` | `POST /customers/bulk-reassign` | `{ customerIds: string[], agentId }` | `Customer[]` | `customers.reassign` |
| `customersService.setStatus` | `PATCH /customers/:id/status` | `{ status: 'active'\|'inactive' }` | `Customer` | `customers.deactivate` |
| `customersService.resetPin` | `POST /customers/:id/reset-pin` | `{ newPin? }` | `{ ok: true }` | `customers.pin.reset` |
| `customersService.getSummary` | `GET /customers/:id/summary` | Path `id` | `{ customer, account, booklets, totalBalance, withdrawals, grantApplications, grantEligibility }` | `customers.view` or self (`customer_portal.access`) |
| `accountsService.list` | `GET /accounts` | `PaginatedQuery` (`filters.status, filters.customerId`) | `Paginated<AccountListItem>` | `accounts.view` |
| `accountsService.getById` | `GET /accounts/:accountId` | Path `accountId` | `AccountDetail` (`account, customer, booklets, totalBalance`) | `accounts.view` |
| `accountsService.getByCustomerId` | `GET /customers/:customerId/account` | Path `customerId` | `AccountDetail` | `accounts.view` or self |
| `accountsService.getBalanceSummary` | `GET /accounts/:accountId/balance` | Path `accountId` | `{ accountId, totalBalance, activeCount, maturedCount, closedCount }` | `accounts.view` or self |

---

### 1.4 Booklets & Batches (`booklets.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `list` | `GET /booklets` | `PaginatedQuery` (`filters.status, filters.packageId, filters.assignedAgentId, filters.customerId`) | `Paginated<BookletListItem>` | `booklets.view` |
| `getById` | `GET /booklets/:bookletId` | Path `bookletId` | `BookletDetail` | `booklets.view` or assigned agent / owning customer |
| `resolveQrCode` | `GET /qr/:code` | Path `code` (raw ID or `/q/<bookletId>`) | `{ booklet, customer, isAssigned }` | Authenticated (`collections.create` / `agent_app.access` / `customer_portal.access`) or public metadata stub returning role redirect target |
| `listBatches` | `GET /booklet-batches` | `PaginatedQuery` (`filters.assignedAgentId`) | `Paginated<BookletBatch>` *(includes unused/assigned counts)* | `booklets.view` |
| `getBatchBooklets` | `GET /booklet-batches/:batchId/booklets` | Path `batchId` | `{ batch, booklets }` | `booklets.view` / `booklets.qr.print` |
| `getStockSummary` | `GET /booklets/stock-summary` | — | `{ totalUnused, headOfficeUnused, agentHeldUnused, byAgent }` | `booklets.view` |
| `generateBatch` | `POST /booklet-batches` | `{ count: 1..500, assignedAgentId? }` | `{ batch, booklets }` (`201`) | `booklets.batch.create` |
| `assignBatch` | `POST /booklet-batches/:batchId/assign` | `{ agentId }` | `BookletBatch` | `booklets.batch.assign` |
| `getNextUnusedForAgent` | `GET /booklets/next-unused` | `?agentId=` | `Booklet \| null` | `booklets.assign` or `agent_app.onboard` |
| `assignBookletToAccount` | `POST /booklets/:bookletId/assign` | `{ accountId, packageId, termMonths, startDate?, dailyAmount?, targetGoal?, members? }` | `Booklet` | `booklets.assign` or `agent_app.onboard` |
| `setStatus` | `PATCH /booklets/:bookletId/status` | `{ status: 'active'\|'matured'\|'withdrawn'\|'closed' }` | `Booklet` | `booklets.assign` / `withdrawals.payout` |
| `getLedger` | `GET /booklets/:bookletId/ledger` | Path `bookletId` | `{ booklet, runningBalance, entries }` | `booklets.view` / `collections.view` / self |
| `getCalendarLedger` | `GET /booklets/:bookletId/calendar` | `?month=YYYY-MM` | `{ month, monthLabel, firstWeekday, days[] }` | `booklets.view` / self |
| `getInterestPreview` | `GET /booklets/:bookletId/interest-preview` | `?asOfDate=YYYY-MM-DD` | `{ principal, ratePercent, interestEarned, projectedInterestAtMaturity, interestForfeited, fee, payable, isMatured, maturityDate, daysRemaining, continuity }` | `booklets.view` / `withdrawals.view` / `customer_portal.interest.view` |

---

### 1.5 Collections & Adjustments (`collections.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `list` | `GET /collections` | `PaginatedQuery` (`filters.agentId, filters.bookletId, filters.customerId, filters.status, filters.packageId, filters.syncState, filters.fromDate, filters.toDate`) | `Paginated<CollectionListItem> & { totalAmount, pageTotalAmount }` | `collections.view` *(agent-scoped on Agent PWA)* |
| `getById` | `GET /collections/:id` | Path `id` | `CollectionDetail` *(includes adjustment history)* | `collections.view` / assigned agent |
| `hasCollectionToday` | `GET /collections/check-today` | `?bookletId=&date=YYYY-MM-DD` | `{ exists: boolean }` | `collections.create` |
| `getDailyGrouped` | `GET /collections/daily-grouped` | `?date=YYYY-MM-DD` | `{ date, groups[] }` *(entries per agent + target)* | `collections.view` |
| `create` | `POST /collections` | `{ bookletId, agentId?, amount, date?, syncState?, reason?, isManual?, signatureNote?, clientId?, idempotencyKey? }` | `Collection` (`201`) | `collections.create` *(manual admin entry gated by `collections.create`)* |
| `getDailyAgentSummary` | `GET /agents/:agentId/daily-summary` | `?date=YYYY-MM-DD` | `{ agentId, agentName, date, dailyTarget, totalAmount, count, uniqueCustomers }` | `collections.view` or self agent |
| `listAdjustments` | `GET /collection-adjustments` | `PaginatedQuery` (`filters.status, filters.agentId, filters.type`) | `Paginated<CollectionAdjustment>` | `collections.view` / `collections.reverse.approve` |
| `requestAdjustment` | `POST /collection-adjustments` | `{ collectionId, type: 'edit'\|'reversal', newAmount?, reason }` | `CollectionAdjustment` (`201`) | `collections.adjust.request` or `agent_app.adjust.request` |
| `decideAdjustment` | `POST /collection-adjustments/:id/decide` | `{ decision: 'approved'\|'declined', note? }` | `CollectionAdjustment` | `collections.reverse.approve` |
| `syncQueued` | `POST /collections/sync` | `{ agentId?, items?: SyncQueueItem[] }` | `{ syncedCount, ids, results?[] }` | `collections.create` & `agent_app.access` |

---

### 1.6 Agents (`agents.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `list` | `GET /agents` | `PaginatedQuery` (`filters.status`) | `Paginated<AgentListItem>` | `agents.view` *(not exposed to `agent` role unless permitted)* |
| `getById` | `GET /agents/:agentId` | Path `agentId` | `AgentDetail` | `agents.view` or self agent |
| `create` | `POST /agents` | `{ name, phone, pin?, zone?, region?, devicePolicy?, dailyTarget?, status?, commissionOverride? }` | `Agent` (`201`) | `agents.create` |
| `update` | `PATCH /agents/:agentId` | `{ name?, phone?, zone?, region?, devicePolicy?, dailyTarget?, status?, commissionOverride? }` | `Agent` | `agents.edit` |
| `resetPin` | `POST /agents/:agentId/reset-pin` | `{ newPin? }` | `{ ok: true }` | `agents.pin.reset` |
| `getPerformance` | `GET /agents/:agentId/performance` | `?date=YYYY-MM-DD` | `{ agentId, date, collected, target, visits, progressPercent, depositStatus }` | `agents.view` or self |
| `getDailyCollections` | `GET /agents/:agentId/daily-collections` | `?fromDate=&toDate=` | `AgentDailyCollection[]` *(date, totalAmount, count, depositedAmount, variance, depositStatus)* | `agents.view` or self |
| `getMonthSummary` | `GET /agents/:agentId/month-summary` | `?month=YYYY-MM` | `AgentMonthSummary` | `agents.view` or self |
| `getEarnings` | `GET /agents/:agentId/earnings` | `?fromDate=&toDate=` | `CommissionBreakdown` | `agents.view` or self (`agent_app.earnings.view`) |

---

### 1.7 Reconciliation & Deposits (`reconciliation.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `getDailyBoard` | `GET /reconciliation/board` | `?date=YYYY-MM-DD` | `ReconciliationRow[]` | `reconciliation.view` |
| `getDayStatus` | `GET /reconciliation/day-status` | `?date=YYYY-MM-DD` | `{ date, locked, lockedCount, totalCount }` | `reconciliation.view` / `collections.create` |
| `listDeposits` | `GET /deposits` | `PaginatedQuery` (`filters.agentId, filters.date, filters.fromDate, filters.toDate`) | `Paginated<Deposit>` | `reconciliation.view` or self agent |
| `recordDeposit` | `POST /deposits` | `{ agentId, date, amount, reference?, slipUrl?, note?, source? }` | `{ deposit, reconciliation }` (`201`) | `reconciliation.deposit.record` |
| `listReconciliations` | `GET /reconciliation` | `PaginatedQuery` (`filters.status, filters.agentId, filters.fromDate, filters.toDate`) | `Paginated<Reconciliation>` | `reconciliation.view` |
| `resolveVariance` | `POST /reconciliation/:id/resolve` | `{ resolutionNote, status?, flagAgentShortfall? }` | `Reconciliation` | `reconciliation.resolve` |
| `getUnresolvedSummary` | `GET /reconciliation/unresolved-summary` | — | `{ shortfallHandling, debtTrackingEnabled, unresolvedCount, shortfallCount, excessCount, pendingCount, totalShortfallVariance, totalExcessVariance, agentShortfallBalances[] }` | `reconciliation.view` |
| `lockDay` | `POST /reconciliation/lock` | `{ target: YYYY-MM-DD \| reconciliationId }` | `Reconciliation \| Reconciliation[]` | `reconciliation.lock` |
| `reopenDay` | `POST /reconciliation/reopen` | `{ target: YYYY-MM-DD \| reconciliationId, reason }` | `Reconciliation \| Reconciliation[]` | `reconciliation.lock` |

---

### 1.8 Withdrawals (`withdrawals.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `list` | `GET /withdrawals` | `PaginatedQuery` (`filters.status, filters.type, filters.agentId, filters.customerId, filters.fromDate, filters.toDate`) | `Paginated<WithdrawalListItem>` | `withdrawals.view` or self customer |
| `getById` | `GET /withdrawals/:id` | Path `id` | `WithdrawalDetail` *(with `continuity`, `ledgerSummary`, `withdrawalRules`)* | `withdrawals.view` or self customer |
| `preview` | `GET /withdrawals/preview` | `?bookletId=` | `WithdrawalPreview` (`bookletId, type, channel, principal, ratePercent, interestEarned, interestForfeited, fee, payable, isMatured`) | `withdrawals.create` / `withdrawals.view` / `customer_portal.withdrawal.request` |
| `createRequest` | `POST /withdrawals` | `{ bookletId, channel?, note?, origin? }` | `Withdrawal` (`201`) | `withdrawals.create` or `customer_portal.withdrawal.request` |
| `decide` | `POST /withdrawals/:id/decide` | `{ decision: 'approved'\|'declined', note? }` *(note required on decline)* | `Withdrawal` | `withdrawals.approve` |
| `recordPayout` | `POST /withdrawals/:id/payout` | `{ payoutReference, channel? }` | `Withdrawal` | `withdrawals.payout` |

---

### 1.9 Grants (`grants.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `getPolicy` | `GET /grants/policy` | — | `GrantPolicy` | `grants.view` or `customer_portal.grant.apply` |
| `getPoolSummary` | `GET /grants/pool` | — | `GrantPoolSummary` (`cycle, poolAmount, committedAmount, disbursedAmount, availableAmount`) | `grants.view` |
| `adjustPool` | `PUT /grants/pool` | `{ poolAmount, cycleLabel?, note? }` | `GrantCycle` | `grants.decide` / `settings.grants.edit` |
| `listEligibleCustomers` | `GET /grants/eligible-customers` | — | `GrantEligibilityItem[]` | `grants.view` |
| `listApplications` | `GET /grants/applications` | `PaginatedQuery` (`filters.status, filters.customerId`) | `Paginated<GrantApplication>` | `grants.view` or self customer |
| `getApplicationById` | `GET /grants/applications/:id` | Path `id` | `GrantApplicationDetail` *(includes `eligibilitySnapshot`)* | `grants.view` or self customer |
| `apply` | `POST /grants/applications` | `{ customerId?, bookletId?, requestedAmount, purpose, notes?, category?, payoutMethod?, attachmentKey?, declaredAt? }` *(Customer Portal 2-step form currently serializes `category`, `payoutMethod`, and `attachment` metadata into `notes` in Phase 1 mock; persist as explicit columns in production)* | `GrantApplication` (`201`) | `customer_portal.grant.apply` or `grants.decide` |
| `decideApplication` | `POST /grants/applications/:id/decide` | `{ decision: 'approved'\|'declined', approvedAmount?, decisionNote? }` | `GrantApplication` | `grants.decide` |
| `recordDisbursement` | `POST /grants/applications/:id/disburse` | `{ disbursementDate?, reference }` | `GrantApplication` | `grants.disburse` |

---

### 1.10 Reports (`reports.service.js`)

All report endpoints accept `?fromDate=YYYY-MM-DD&toDate=YYYY-MM-DD&agentId=&packageId=` (and `?withinDays=30` on `upcoming-maturities`) and return `{ rows: object[], totals: object, meta?: object }`. Requests also require `reports.view`, and CSV/print export buttons gate on `reports.export`.

| Service Method | HTTP Method & Path | Required Permission |
| :--- | :--- | :--- |
| `dailyCollectionSummary` | `GET /reports/daily-collections` | `reports.daily_collections.view` |
| `agentPerformance` | `GET /reports/agent-performance` | `reports.agent_performance.view` |
| `collectionsByPackageAndTerm` | `GET /reports/package-term` | `reports.package_term.view` |
| `depositsAndVariances` | `GET /reports/deposits-variances` | `reports.deposits_variances.view` |
| `savingsPortfolio` | `GET /reports/savings-portfolio` | `reports.savings_portfolio.view` |
| `upcomingMaturities` | `GET /reports/upcoming-maturities` | `reports.upcoming_maturities.view` |
| `interestLiabilityEstimate` | `GET /reports/interest-liability` | `reports.interest_liability.view` |
| `withdrawalsReport` | `GET /reports/withdrawals` | `reports.withdrawals.view` |
| `commissionStatement` | `GET /reports/commission-statement` | `reports.commission_statement.view` |
| `grantPoolAndAwards` | `GET /reports/grant-pool` | `reports.grant_pool.view` |
| `customerGrowth` | `GET /reports/customer-growth` | `reports.customer_growth.view` |

---

### 1.11 Notifications, Issues & Audit (`notifications.service.js`, `audit.service.js`)

| Service Method | HTTP Method & Path | Request Payload / Params | Response Shape | Required Permission |
| :--- | :--- | :--- | :--- | :--- |
| `notificationsService.list` | `GET /notifications` | `PaginatedQuery` (`filters.read, filters.category, filters.kind, filters.fromDate, filters.toDate`) *(production: strictly scope by recipient `target_user_id` / `target_role` so internal admin operational alerts never appear on customer/agent feeds)* | `Paginated<Notification>` | `notifications.view` or self customer/agent |
| `notificationsService.getUnreadCount` | `GET /notifications/unread-count` | — | `{ count: number }` | `notifications.view` / Authenticated |
| `notificationsService.getOperationalSummary` | `GET /notifications/operational-summary` | — | `{ shortfalls, pendingAdjustments, pendingWithdrawals, pendingGrants, lowStockAgents, maturedBooklets }` | `notifications.view` / `dashboard.view` |
| `notificationsService.markRead` | `POST /notifications/:id/read` | Path `id` | `Notification` | `notifications.view` / Recipient |
| `notificationsService.markUnread` | `POST /notifications/:id/unread` | Path `id` | `Notification` | `notifications.view` / Recipient |
| `notificationsService.markAllRead` | `POST /notifications/mark-all-read` | — | `{ ok: true }` | `notifications.view` / Recipient |
| `notificationsService.create` | `POST /notifications` | `{ kind?, category, title, message, link?, targetRole? }` | `Notification` (`201`) | Internal / `issues.manage` |
| `notificationsService.listIssues` | `GET /issues` | `PaginatedQuery` (`filters.status, filters.type, filters.priority`) | `Paginated<Issue>` | `issues.view` |
| `notificationsService.getIssueById` | `GET /issues/:issueId` | Path `issueId` | `Issue` | `issues.view` |
| `notificationsService.createIssue` | `POST /issues` | `{ title, type, message?, relatedCustomerId?, relatedBookletId?, relatedAgentId?, priority? }` | `Issue` (`201`) | `issues.manage` |
| `notificationsService.updateIssue` | `PATCH /issues/:issueId` | `{ status?, priority?, assigneeId?, assignedTo?, resolutionNote? }` | `Issue` | `issues.manage` |
| `notificationsService.addIssueNote` | `POST /issues/:issueId/notes` | `{ text }` | `Issue` | `issues.manage` |
| `auditService.list` | `GET /audit-logs` | `PaginatedQuery` (`filters.actorId, filters.action, filters.entity, filters.fromDate, filters.toDate`) | `Paginated<AuditEntry>` | `audit.view` |
| `auditService.getFilterOptions` | `GET /audit-logs/filters` | — | `{ actors[], actions[], entities[] }` | `audit.view` |
| `auditService.listByCustomer` | `GET /customers/:customerId/audit-logs` | `PaginatedQuery` | `Paginated<AuditEntry>` | `audit.view` or `customers.view` |
| `auditService.listByAgent` | `GET /agents/:agentId/audit-logs` | `PaginatedQuery` | `Paginated<AuditEntry>` | `audit.view` or `agents.view` |
| `auditService.getById` | `GET /audit-logs/:id` | Path `id` | `AuditEntry` | `audit.view` |
| `auditService.log` | *(Server internal)* | `{ action, entity, entityId, before?, after? }` | `AuditEntry` | Server-only (do not expose public arbitrary log write) |

---

## 2. Data Schema (Derived from `schema.js` & `seed.js`)

Recommended PostgreSQL mapping for all 19 mock collections. Store monetary amounts either in kobo (`BIGINT`) or exact `NUMERIC(14,2)` consistently across ledgers.

| Table | PK | Columns & Types | Foreign Keys & Unique Constraints | Recommended Indexes |
| :--- | :--- | :--- | :--- | :--- |
| **`settings`** | `key` (`TEXT`) | `value` (`JSONB NOT NULL`), `updated_by` (`TEXT`), `updated_at` (`TIMESTAMPTZ`) | 14 seeded keys: `company`, `branding`, `terms`, `packages`, `interestMatrix`, `commission`, `collectionRules`, `reconciliationRules`, `deposits`, `withdrawalRules`, `continuityRules`, `grantPolicy`, `bookletNumbering`, `labels` | PK on `key` |
| **`permissions`** | `key` (`TEXT`) | `module` (`TEXT`), `module_label` (`TEXT`), `action` (`TEXT`), `label` (`TEXT`) | Seeded from `PERMISSION_CATALOGUE` (86 keys: added granular `settings.staff.*` actions; removed `settings.demo.reset`) | `(module)` |
| **`roles`** | `id` (`TEXT`) | `name` (`TEXT UNIQUE NOT NULL`), `description` (`TEXT`), `locked` (`BOOLEAN DEFAULT false`), `permissions` (`JSONB` or join table `role_permissions(role_id, permission_key)`) | `permissions` -> `permissions.key` | PK on `id`, GIN on `permissions` (or PK `(role_id, permission_key)` on join table) |
| **`users`** | `id` (`TEXT`) | `staff_code` (`TEXT UNIQUE`), `name` (`TEXT`), `email` (`CITEXT UNIQUE NOT NULL` — *immutable*), `phone` (`TEXT`), `avatar_key` (`TEXT`), `job_title` (`TEXT`), `department` (`TEXT`), `branch` (`TEXT`), `address` (`TEXT`), `emergency_contact` (`TEXT`), `notes` (`TEXT`), `password_hash` (`TEXT NOT NULL`), `role_id` (`TEXT NOT NULL`), `status` (`TEXT` — `active\|suspended\|inactive`), `status_reason` (`TEXT`), `suspended_at` (`TIMESTAMPTZ`), `last_login_at` (`TIMESTAMPTZ`), `created_at` (`TIMESTAMPTZ`) | `role_id -> roles.id` | Unique `(email)`, Unique `(staff_code)`, `(role_id, status)` |
| **`agents`** | `id` (`TEXT`) | `name` (`TEXT`), `phone` (`TEXT UNIQUE NOT NULL`), `pin_hash` (`TEXT NOT NULL`), `zone` (`TEXT`), `region` (`TEXT`), `device_policy` (`TEXT`), `daily_target` (`NUMERIC(14,2)`), `role_id` (`TEXT`), `status` (`TEXT`), `commission_override` (`JSONB`), `created_at` (`DATE`) | `role_id -> roles.id` | Unique `(phone)`, `(status, zone)` |
| **`customers`** | `id` (`TEXT`) | `name` (`TEXT`), `phone` (`TEXT UNIQUE NOT NULL`), `pin_hash` (`TEXT NOT NULL`), `address` (`TEXT`), `id_type` (`TEXT`), `id_number` (`TEXT`), `bvn_nin_encrypted` (`BYTEA`), `bvn_nin_last4` (`CHAR(4)`), `bvn_nin_hash` (`TEXT`), `photo_key` (`TEXT`), `next_of_kin` (`JSONB`), `agent_id` (`TEXT`), `role_id` (`TEXT`), `status` (`TEXT`), `created_at` (`DATE`) | `agent_id -> agents.id`, `role_id -> roles.id` | Unique `(phone)`, `(agent_id, status)`, `(bvn_nin_hash)` |
| **`accounts`** | `id` (`TEXT`) | `customer_id` (`TEXT NOT NULL`), `status` (`TEXT`), `created_at` (`DATE`) | `customer_id -> customers.id` | `(customer_id)` |
| **`booklet_batches`** | `id` (`TEXT`) | `prefix` (`TEXT`), `start_number` (`INT`), `end_number` (`INT`), `count` (`INT`), `assigned_agent_id` (`TEXT`), `created_at` (`DATE`) | `assigned_agent_id -> agents.id` | `(assigned_agent_id, created_at DESC)` |
| **`booklets`** | `id` (`TEXT`) | `batch_id` (`TEXT`), `account_id` (`TEXT`), `customer_id` (`TEXT`), `assigned_agent_id` (`TEXT`), `package_id` (`TEXT`), `term_months` (`INT`), `start_date` (`DATE`), `maturity_date` (`DATE`), `daily_amount` (`NUMERIC(14,2)`), `target_goal` (`JSONB`), `members` (`JSONB DEFAULT '[]'`), `balance` (`NUMERIC(14,2) DEFAULT 0`), `status` (`TEXT`) | `batch_id -> booklet_batches.id`, `account_id -> accounts.id`, `customer_id -> customers.id`, `assigned_agent_id -> agents.id` | `(status, assigned_agent_id)`, `(customer_id, status)`, `(maturity_date) WHERE status='active'` |
| **`collections`** | `id` (`TEXT`) | `booklet_id` (`TEXT NOT NULL`), `customer_id` (`TEXT NOT NULL`), `agent_id` (`TEXT`), `amount` (`NUMERIC(14,2) NOT NULL`), `original_amount` (`NUMERIC(14,2)`), `date` (`DATE NOT NULL`), `timestamp` (`TIMESTAMPTZ NOT NULL`), `status` (`TEXT`), `sync_state` (`TEXT`), `adjustment_id` (`TEXT`), `note` (`TEXT`), `signature_note` (`TEXT`), `client_id` (`UUID`), `idempotency_key` (`TEXT`) | `booklet_id -> booklets.id`, `customer_id -> customers.id`, `agent_id -> agents.id` | `(booklet_id, date)`, `(agent_id, date)`, `(date, status)`, Unique `(agent_id, idempotency_key) WHERE idempotency_key IS NOT NULL` |
| **`collection_adjustments`** | `id` (`TEXT`) | `collection_id` (`TEXT NOT NULL`), `booklet_id` (`TEXT NOT NULL`), `agent_id` (`TEXT`), `type` (`TEXT`), `original_amount` (`NUMERIC(14,2)`), `new_amount` (`NUMERIC(14,2)`), `reason` (`TEXT NOT NULL`), `status` (`TEXT`), `decision_note` (`TEXT`), `requested_by` (`TEXT`), `decided_by` (`TEXT`), `created_at` (`TIMESTAMPTZ`), `decided_at` (`TIMESTAMPTZ`) | `collection_id -> collections.id`, `booklet_id -> booklets.id`, `requested_by -> agents.id` (or actor ID) | `(status, created_at DESC)`, `(collection_id)` |
| **`deposits`** | `id` (`TEXT`) | `agent_id` (`TEXT NOT NULL`), `date` (`DATE NOT NULL`), `amount` (`NUMERIC(14,2) NOT NULL`), `reference` (`TEXT`), `slip_key` (`TEXT`), `note` (`TEXT`), `source` (`TEXT`), `recorded_by` (`TEXT`), `created_at` (`TIMESTAMPTZ`) | `agent_id -> agents.id` | `(agent_id, date)`, `(reference)` |
| **`reconciliations`** | `id` (`TEXT`) | `agent_id` (`TEXT NOT NULL`), `date` (`DATE NOT NULL`), `expected_total` (`NUMERIC(14,2)`), `deposited_amount` (`NUMERIC(14,2)`), `deposit_id` (`TEXT`), `variance` (`NUMERIC(14,2)`), `status` (`TEXT`), `locked` (`BOOLEAN DEFAULT false`), `reopened` (`BOOLEAN DEFAULT false`), `reopen_reason` (`TEXT`), `resolution_note` (`TEXT`), `resolved_by` (`TEXT`), `resolved_at` (`TIMESTAMPTZ`), `flagged_as_shortfall` (`BOOLEAN DEFAULT false`), `agent_debt_amount` (`NUMERIC(14,2) DEFAULT 0`) | `agent_id -> agents.id`, `deposit_id -> deposits.id`, Unique `(agent_id, date)` | Unique `(agent_id, date)`, `(date, status)` |
| **`withdrawals`** | `id` (`TEXT`) | `booklet_id` (`TEXT NOT NULL`), `customer_id` (`TEXT NOT NULL`), `type` (`TEXT`), `principal` (`NUMERIC(14,2)`), `interest_earned` (`NUMERIC(14,2)`), `interest_forfeited` (`NUMERIC(14,2)`), `fee` (`NUMERIC(14,2)`), `payable` (`NUMERIC(14,2)`), `channel` (`TEXT`), `payout_reference` (`TEXT`), `origin` (`TEXT`), `note` (`TEXT`), `decision_note` (`TEXT`), `status` (`TEXT`), `requested_by` (`TEXT`), `decided_by` (`TEXT`), `created_at` (`TIMESTAMPTZ`), `decided_at` (`TIMESTAMPTZ`), `paid_at` (`TIMESTAMPTZ`) | `booklet_id -> booklets.id`, `customer_id -> customers.id` | `(status, created_at DESC)`, `(customer_id)`, Unique partial `(booklet_id) WHERE status = 'pending'` |
| **`grants`** | `id` (`TEXT`) | `cycle_label` (`TEXT`), `profit_share_percent` (`NUMERIC(5,2)`), `pool_amount` (`NUMERIC(14,2)`), `disbursed_amount` (`NUMERIC(14,2)`), `status` (`TEXT`), `created_at` (`TIMESTAMPTZ`) | — | `(status)` |
| **`grant_applications`** | `id` (`TEXT`) | `grant_id` (`TEXT`), `customer_id` (`TEXT NOT NULL`), `booklet_id` (`TEXT`), `continuous_months` (`NUMERIC(5,1)`), `category` (`TEXT`), `payout_method` (`TEXT`), `requested_amount` (`NUMERIC(14,2)`), `approved_amount` (`NUMERIC(14,2)`), `purpose` (`TEXT`), `notes` (`TEXT`), `attachment_key` (`TEXT`), `declared_at` (`TIMESTAMPTZ`), `status` (`TEXT`), `decision_note` (`TEXT`), `decided_by` (`TEXT`), `created_at` (`TIMESTAMPTZ`), `disbursed_at` (`TIMESTAMPTZ`), `disbursement_reference` (`TEXT`) | `grant_id -> grants.id`, `customer_id -> customers.id`, `booklet_id -> booklets.id` | `(status, created_at DESC)`, `(customer_id)` |
| **`notifications`** | `id` (`TEXT`) | `kind` (`TEXT` — `notification\|issue`), `category` (`TEXT`), `title` (`TEXT`), `message` (`TEXT`), `link` (`TEXT`), `target_role` (`TEXT`), `read` (`BOOLEAN DEFAULT false`), `type` (`TEXT`), `related_customer_id` (`TEXT`), `related_booklet_id` (`TEXT`), `related_agent_id` (`TEXT`), `assignee_id` (`TEXT`), `assigned_to` (`TEXT`), `status` (`TEXT`), `priority` (`TEXT`), `notes` (`JSONB DEFAULT '[]'`), `created_at` (`TIMESTAMPTZ`) | Nullable FKs to `customers`, `booklets`, `agents` | `(kind, read, created_at DESC)`, `(kind, status)` *(recommended: split `notifications` & `issues` tables cleanly if desired while keeping API shape)* |
| **`audit_log`** | `id` (`TEXT`) | `actor_id` (`TEXT`), `actor_name` (`TEXT`), `action` (`TEXT NOT NULL`), `entity` (`TEXT NOT NULL`), `entity_id` (`TEXT`), `before` (`JSONB`), `after` (`JSONB`), `ip_address` (`INET`), `user_agent` (`TEXT`), `timestamp` (`TIMESTAMPTZ NOT NULL`) | Append-only | `(timestamp DESC)`, `(entity, entity_id)`, `(actor_id, timestamp DESC)` |
| **`sessions`** | `id` (`TEXT`) | `user_id` (`TEXT NOT NULL`), `surface` (`TEXT NOT NULL`), `role_id` (`TEXT NOT NULL`), `refresh_token_hash` (`TEXT`), `device_id` (`TEXT`), `expires_at` (`TIMESTAMPTZ NOT NULL`), `revoked_at` (`TIMESTAMPTZ`), `created_at` (`TIMESTAMPTZ`) | `role_id -> roles.id` | `(user_id, surface)`, `(expires_at)` |

---

## 3. Business Rules That Must Move Server-Side

All calculations and state transitions in `src/js/services/` and `src/js/services/calculations.js` must execute authoritatively inside database transactions on the backend (never trust client-submitted interest, payout totals, continuity status, variances, or balances):

1. **Interest & Maturity Calculation (`calculations.js`):**
   - `maturityDate = startDate + termMonths` (calendar months).
   - Effective rate resolves from `interestMatrix.overrides[packageId].rates[termMonths]` unless `inherit === true` (falls back to `terms.items[].defaultInterestPercent`).
   - Basis: `final_principal_at_maturity` (`1.0x`) vs `running` (`0.85x` demo factor in Phase 1).
   - Early withdrawal applies `terms.earlyWithdrawalRule`: `forfeit_all` (`interestEarned = 0`), `partial_interest` (`round(gross * partialPercent / 100)`), or full interest; broken continuity with `continuityRules.breakResetsInterest = true` forfeits interest.
   - Fees apply `withdrawalRules.feeType` (`none` / `flat` / `percentage` of `principal + interestEarned`), and `payable = max(0, principal + interestEarned - fee)`.
2. **Continuity & Grant Eligibility (`calculations.js`):**
   - Evaluates calendar working days from `company.workingDays` (`Mon–Sat` default).
   - Counts consecutive missed working days `>= continuityRules.missedDaysForBreak` and total missed days `> floor(max(1, elapsedMonths)) * continuityRules.graceDaysPerMonth` to determine streak break (`isBroken`) and reset start date.
   - Grant eligibility requires: `grantPolicy.enabled !== false`, `customer.status === 'active'`, at least one `active`/`matured` booklet meeting `continuousMonths >= grantPolicy.minContinuousMonths` (respecting `requireContinuity` & `breakResetsGrant`).
3. **Collections, Validation & Ledger Immutability (`collections.service.js`):**
   - Reject collections if booklet status is not `active` or `matured` (`409 INVALID_STATE`) or if `(agentId, date)` is locked (`409 DAY_LOCKED`).
   - Enforce `collectionRules.minAmount` / `maxAmount`, package `minDailyAmount` / `maxDailyAmount` / `dailyCeiling`, `requireStampNote`, and mandatory `reason` for `isManual` admin entries.
   - Atomically insert `collections`, recompute `booklets.balance = sum(amount) WHERE status != 'reversed'`, and sync `reconciliations.expected_total`.
   - **No deletions:** adjustment approvals (`collections.reverse.approve`) mark reversals as `status = 'reversed'` (preserving original rows) and mark edits as `status = 'adjusted'` with `original_amount` preserved. Enforce `collectionRules.allowedEditWindowHours`.
4. **Reconciliation, Variance & Day Locking (`reconciliation.service.js`):**
   - `variance = depositedAmount - expectedTotal`. Classify via `reconciliationRules.toleranceAmount`: `|variance| <= tolerance -> matched`, `< 0 -> shortfall`, `> 0 -> excess`.
   - Shortfall resolution enforces `reconciliationRules.shortfallHandling` (`flag_only` vs `track_agent_debt` populating `agentDebtAmount`).
   - Day locking supports explicit `lockDay` and automatic date locking via `reconciliationRules.autoLockAfterDays`; locked days block collections, adjustments, and deposit edits (`409 DAY_LOCKED`) until reopened via `reopenDay` with a mandatory audit reason.
5. **Withdrawals & Grants Workflows (`withdrawals.service.js`, `grants.service.js`):**
   - Block duplicate pending withdrawal per booklet (`409 DUPLICATE`), verify `principal > 0`, verify `withdrawalRules.enabledForCustomerPortal` for customer origin, validate `channel` against `withdrawalRules.payoutChannels`, auto-approve only if `withdrawalRules.requireManagerApproval === false`, and require a note when declining.
   - On `recordPayout`, atomically transition withdrawal -> `paid` and booklet -> `withdrawn` with `balance = 0`.
   - On `grants.recordDisbursement`, require `approved` status and atomically increment `grants.disbursed_amount`.
6. **Agent Commission (`calculations.js`):**
   - Rule precedence: `commission.agentOverrides[agentId] || agent.commissionOverride` -> `commission.roleOverrides[agent.roleId]` -> global `commission`.
   - Models: `percentage`, `flat_per_day`, `flat_per_customer`, `tiered` (evaluated per daily gross collection total), `salary`, `none`; always exclude `reversed` collections.
7. **Booklet Numbering & Lifecycle (`booklets.service.js`):**
   - Allocate serial IDs inside a DB transaction/sequence using `bookletNumbering` (`prefix`, `year`, `padLength`, `separator`, `nextSequence`), preventing concurrent batch collisions.
   - Validate package `active !== false`, `allowedTerms`, and `maxMembers` on assignment; allow status transitions `unused -> active -> matured|withdrawn|closed`.

---

## 4. Offline Sync Requirements for the Agent PWA (Proposed Behaviour)

Currently, `public/sw.js` caches static/HTML shell assets (`monieway-agent-v1`), and `src/js/agent/offline.js` flags entries in localStorage as `syncState: 'queued'` until `collectionsService.syncQueued(agentId)` flips them to `'synced'`. For production, implement:

1. **Client Queue Format (IndexedDB):**
   ```json
   {
     "clientId": "c1f8c2a0-7d14-4d8e-9b2a-9123456789ab",
     "idempotencyKey": "agt-1:MW-2026-0042:2026-12-03:c1f8c2a0",
     "opType": "collection.create",
     "agentId": "agt-1",
     "deviceId": "dev-fingerprint-or-uuid",
     "capturedAt": "2026-12-03T10:14:22.000Z",
     "payload": {
       "bookletId": "MW-2026-0042",
       "amount": 2000,
       "date": "2026-12-03",
       "signatureNote": "Customer signed"
     },
     "retryCount": 0
   }
   ```
   Supported offline `opType`s: `collection.create` (primary), optionally `deposit.record` and `customer.onboard` (only if booklet stock is pre-reserved to `assigned_agent_id`).
2. **Idempotent Sync Endpoint (`POST /api/v1/collections/sync`):**
   - Enforce a unique constraint on `(agent_id, idempotency_key)`. Repeat deliveries return `status: "duplicate"` with the already-created `serverId` rather than double-crediting the booklet.
   - Process batches atomically per item and return `{ syncedCount, results: [{ clientId, status: "synced"|"duplicate"|"conflict"|"rejected", serverId?, errorCode?, message? }] }`.
3. **Conflict & Skew Rules:**
   - **Locked Reconciliation Day:** If an offline entry arrives after the manager locked `payload.date`, reject with `DAY_LOCKED` (or configurable quarantine queue for manager review via `reopenDay` + manual post).
   - **Booklet Closed/Withdrawn/Reassigned:** Reject with `INVALID_STATE` (`CONFLICT`) and notify the manager/agent so cash collected can be resolved operationally.
   - **Same-Day Multiple Visits:** Because `warnDuplicateSameDay` is non-blocking after confirmation in the UI, include `allowDuplicateSameDay: true` on confirmed entries so sync does not false-fail valid repeat deposits.
   - **Timestamps & Backoff:** Persist both client `capturedAt` and server `receivedAt`; reject entries older than a configured offline TTL or future-skewed > 15 minutes. Retry transient `5xx`/network errors with exponential backoff + jitter; keep `4xx` conflicts visible in the Agent UI until acknowledged.

---

## 5. Auth, RBAC, Audit Logging & File Storage

- **Auth per Surface:**
  - **Admin (`/admin/*`, `surface: 'admin'`):** Email + password (`Argon2id` or `bcrypt` cost >= 12); reject `users.status === 'suspended'` (`403 ACCOUNT_SUSPENDED`) or non-`active` (`403 ACCOUNT_INACTIVE`); immediately revoke active sessions in `sessions` on suspend, deactivate, force sign out (`POST /staff/:userId/sessions/revoke`), or delete; enforce immutable `users.email` (`400 EMAIL_IMMUTABLE`); track `last_login_at`; support short-lived access JWT + revocable refresh token in `sessions`. Prepare optional TOTP 2FA for Super Admin/Finance.
  - **Agent (`/agent/*`, `surface: 'agent'`):** Phone + hashed PIN/password (`Argon2id`/`bcrypt`), verifying `agents.status === 'active'`. Reserve `deviceId` / `devicePolicy` enforcement hooks for Phase 2 (Open Question #12).
  - **Customer (`/customer/*`, `surface: 'customer'`):** Phone + hashed PIN/password (Phase 2: OTP / reset via SMS). Always scope reads/writes strictly to `customerId === session.userId`.
- **Server-Side RBAC Enforcement:**
  - Middleware must resolve live role permissions from DB/cache (invalidated when `PATCH /rbac/roles/:id` runs), **never** trusting client-supplied permission arrays or role names.
  - Enforce granular staff permissions (`settings.staff.view`, `create`, `edit`, `password.reset`, `suspend`, `sessions.revoke`, `deactivate`, `delete`, plus `settings.staff.manage` umbrella).
  - Reject edits/deletes on `roles.locked === true` (`super_admin`) with `403 LOCKED_ROLE`.
  - Enforce data scope (`session.scope`) on queries (e.g., Agent only reads assigned customers/own collections; Customer only reads own accounts/booklets/withdrawals/grants).
  - `"Preview as role"` must remain a strictly read-only frontend simulation (or backed by a server-enforced read-only header that forbids `POST`/`PUT`/`PATCH`/`DELETE`).
- **Immutable Audit Logging (`audit_log`):**
  - Grant the application DB user `INSERT` and `SELECT` only (no `UPDATE`/`DELETE` permissions on `audit_log`).
  - Populate `actor_id`, `actor_name`, `ip_address`, `user_agent`, `timestamp` from verified server request context.
  - Automatically redact secrets (`password`, `passwordHash`, `pin`, `pinHash`) and mask `bvnNin` before writing `before`/`after` snapshots.
- **File Storage (Photos, Avatars, Grant Attachments, Deposit Slips, Branding Logos):**
  - Replace frontend base64 DataURLs (`customers.photoUrl`, `users.avatarUrl`, `grantApplications` attachments, `deposits.slipUrl`, `branding.logoUrl`) with direct-to-object-storage (S3 / R2 / GCS) presigned `PUT` URLs (`POST /api/v1/uploads/presign`).
  - Enforce `image/jpeg`, `image/png`, `image/webp` MIME types (plus `application/pdf` for customer grant supporting quotes/invoices), `<= 5 MB` server limit (500 KB client limit), image re-encoding / EXIF metadata stripping, and store opaque `objectKey` (`avatar_key`, `photo_key`, `attachment_key`, `slip_key`) in DB.
  - Keep KYC passport photos, staff avatars, grant attachments, and deposit slips in a **private** bucket served via short-lived signed `GET` URLs only to authorized roles; brand logos may use a public CDN bucket.

---

## 6. Security, Compliance Checklist & Open Questions

### Security & NDPR / NDPA 2023 Checklist

- [ ] **BVN / NIN Protection:** Encrypt `bvn_nin` with KMS envelope encryption (AES-256-GCM); store `bvn_nin_last4` + salted HMAC blind index (`bvn_nin_hash`) for exact lookup without exposing plaintext. Always mask (`*******1234`) in standard API payloads (`GET /customers`, `GET /customers/:id`) and gate full reveal behind a dedicated audited endpoint if ever needed. Never write raw BVN/NIN to logs or `audit_log`.
- [ ] **NDPR Consent & Retention:** Record explicit onboarding consent timestamp + policy version; honor customer data-subject access (`GET /customers/:id/summary`, statements) and anonymize/archive PII after statutory financial record retention periods without deleting accounting ledger entries.
- [ ] **Transport & Storage Encryption:** Enforce TLS 1.2+/1.3 (HSTS enabled), AES-256 encryption at rest on database, backups, and S3 buckets.
- [ ] **Rate Limiting & Brute-Force Protection:** Apply strict throttling on `/auth/agent/login` and `/auth/customer/login` (4-digit PIN keyspace requires lockout/cooldown after e.g. 5 failed attempts + admin PIN reset), IP throttling on `/auth/staff/login`, throttling on `/qr/:code` to prevent sequential booklet enumeration, and throttling on withdrawal/grant submission endpoints.
- [ ] **HTTP & App Hardening:** Strict CORS allowlist, CSRF protection if using cookies, strict CSP headers (`script-src 'self'`), parameterized SQL everywhere, upload virus/MIME sniffing checks.

### Deferred Business Decisions (`PROJECT.md` Section 10)

Every item below is already parameterized in `settings`; confirm final production values/behaviour with stakeholders before locking backend workflows:

| # | Question (`PROJECT.md` §10) | Settings Key / Backend Touchpoint |
| :--- | :--- | :--- |
| 1 | Bank deposit recording method & Paystack/Flutterwave/bank feed integration | `deposits.recordingMethod`, `POST /deposits` (`source` field) |
| 2 | Shortfall handling: flag only vs agent debt tracking | `reconciliationRules.shortfallHandling`, `POST /reconciliation/:id/resolve` |
| 3 | Target Save recalculation behaviour when days are missed | `packages[].recalculateOnMissedDays` |
| 4 | Business Float daily ceiling | `packages[].dailyCeiling`, `POST /collections` validation |
| 5 | Group Save maximum members and booklet structure (single vs per-member) | `packages[].maxMembers`, `separateBookletsPerMember`, `booklets.members` |
| 6 | Exact definition of "continuous saving" for interest and Grant eligibility | `continuityRules`, `calculations.js` -> server evaluator |
| 7 | Interest calculation basis (`final_principal_at_maturity` vs `running`) & per-package rates | `interestMatrix`, `terms` |
| 8 | Withdrawal payout channels and fees (`none` / `flat` / `percentage`) | `withdrawalRules`, `POST /withdrawals` & `payout` |
| 9 | Regulatory wording for customer-facing terminology | `labels`, `company`, legal notices |
| 10 | Agent commission model details (`percentage`, `flat_per_day`, `flat_per_customer`, `tiered`, `salary`, `none`) | `commission`, `/agents/:id/earnings`, `/reports/commission-statement` |
| 11 | QR payload format (plain booklet ID vs signed/HMAC token to prevent guessing) | `GET /qr/:code` (`resolveQrCode`) |
| 12 | Agent login method & device binding policy (replacing phone + PIN placeholder) | `POST /auth/agent/login`, `agents.device_policy` |
