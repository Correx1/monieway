# MonieWay Frontend Service Layer (Backend Contract)

All UI pages call these async Promise-based services only. Pages never import or mutate `src/js/db/db.js` directly. Every write records an immutable `auditLog` entry and emits an event via `src/js/core/store.js`.

Standard list query shape: `{ search?, filters?, sortBy?, sortDir?, page?, pageSize? }` -> `{ items, total, page, pageSize }`.

---

## `settings.service.js` (`settingsService`)
- `getAll() -> Promise<Record<string, any>>`
- `getAllWithMeta() -> Promise<Record<string, { key, value, updatedBy, updatedAt }>>`
- `getGroup(key) -> Promise<any>`
- `getGroupWithMeta(key) -> Promise<{ key, value, updatedBy, updatedAt }>`
- `updateGroup(key, value) -> Promise<any>` *(stamps updatedBy/updatedAt, writes audit, emits `settings:updated`)*
- `getLabel(labelKey, fallback?) -> Promise<string>`
- `getEffectiveInterestRate(packageId, termMonths) -> Promise<number>`
- `simulateInterest({ dailyAmount?, principal?, packageId, termMonths, isMatured?, previewSettings? }) -> Promise<InterestSimulation>`
- `simulateCommission({ agentId, fromDate?, toDate?, previewCommission? }) -> Promise<CommissionSimulation>`
- `resetDemoData() -> Promise<DbMeta>` *(emits `db:reset`)*

## `auth.service.js` (`authService`)
- `loginStaff({ email, password }) -> Promise<Session>` *(emits `auth:login`)*
- `loginAgent({ phone, pin }) -> Promise<Session>` *(emits `auth:login`)*
- `loginCustomer({ phone, pin }) -> Promise<Session>` *(emits `auth:login`)*
- `loginAsDemo(persona) -> Promise<Session>`
- `getCurrentSession() -> Promise<Session | null>` *(Session includes `user`, `role`, `permissions`, `scope`, `surface`, `expiresAt`)*
- `logout() -> Promise<boolean>` *(emits `auth:logout`)*
- `changePassword({ userId, currentPassword, newPassword }) -> Promise<boolean>`
- `changePin({ entityType, id, currentPin, newPin }) -> Promise<boolean>`
- `listPermissions() -> Promise<Permission[]>`
- `listRoles() -> Promise<Role[]>`
- `getRole(roleId) -> Promise<Role>`
- `createRole({ name, description?, permissions? }) -> Promise<Role>` *(emits `roles:updated`)*
- `duplicateRole(roleId, newName?) -> Promise<Role>` *(emits `roles:updated`)*
- `updateRole(roleId, patch) -> Promise<Role>` *(emits `roles:updated`)*
- `deleteRole(roleId) -> Promise<boolean>` *(emits `roles:updated`)*
- `listStaff(query?) -> Promise<Paginated<StaffUser>>`
- `createStaff({ name, email, phone?, roleId, password? }) -> Promise<StaffUser>` *(emits `staff:updated`)*
- `updateStaff(userId, patch) -> Promise<StaffUser>` *(emits `staff:updated`)*
- `resetStaffPassword(userId, newPassword?) -> Promise<boolean>` *(emits `staff:updated`)*
- `setStaffStatus(userId, status) -> Promise<StaffUser>` *(emits `staff:updated`)*

## `customers.service.js` (`customersService`)
- `list(query?) -> Promise<Paginated<CustomerListItem>>`
- `getById(id) -> Promise<CustomerDetail>`
- `findByPhone(phone) -> Promise<Customer | null>`
- `create(payload) -> Promise<{ customer, account, booklet }>` *(emits `customers:created`)*
- `update(id, patch) -> Promise<Customer>` *(emits `customers:updated`)*
- `reassignAgent(customerId, agentId) -> Promise<Customer>` *(emits `customers:updated`)*
- `bulkReassignAgent(customerIds, agentId) -> Promise<Customer[]>` *(emits `customers:updated`)*
- `setStatus(customerId, status) -> Promise<Customer>` *(emits `customers:updated`)*
- `resetPin(customerId, newPin?) -> Promise<Customer>`
- `getSummary(customerId) -> Promise<CustomerSummary>`

## `accounts.service.js` (`accountsService`)
- `list(query?) -> Promise<Paginated<AccountListItem>>`
- `getById(accountId) -> Promise<AccountDetail>`
- `getByCustomerId(customerId) -> Promise<AccountDetail>`
- `getBalanceSummary(accountId) -> Promise<AccountBalanceSummary>`

## `booklets.service.js` (`bookletsService`)
- `list(query?) -> Promise<Paginated<BookletListItem>>`
- `getById(bookletId) -> Promise<BookletDetail>`
- `resolveQrCode(code) -> Promise<{ booklet, customer, isAssigned }>`
- `listBatches(query?) -> Promise<Paginated<BookletBatch>>`
- `getBatchBooklets(batchId) -> Promise<{ batch, booklets }>`
- `getStockSummary() -> Promise<{ totalUnused, headOfficeUnused, agentHeldUnused, byAgent }>`
- `generateBatch({ count?, assignedAgentId? }) -> Promise<{ batch, booklets }>` *(emits `booklets:batch_created`)*
- `assignBatch(batchId, agentId) -> Promise<BookletBatch>` *(emits `booklets:updated`)*
- `getNextUnusedForAgent(agentId?) -> Promise<Booklet | null>`
- `assignBookletToAccount({ bookletId, accountId, packageId, termMonths, startDate?, dailyAmount?, targetGoal?, members? }) -> Promise<Booklet>` *(emits `booklets:updated`)*
- `setStatus(bookletId, status) -> Promise<Booklet>` *(emits `booklets:updated`)*
- `getLedger(bookletId) -> Promise<{ booklet, runningBalance, entries }>`
- `getCalendarLedger(bookletId, monthStr?) -> Promise<CalendarLedger>`
- `getInterestPreview(bookletId, asOfDate?) -> Promise<InterestBreakdown>`

## `collections.service.js` (`collectionsService`)
- `list(query?) -> Promise<Paginated<CollectionListItem> & { totalAmount, pageTotalAmount }>`
- `getById(collectionId) -> Promise<CollectionDetail>`
- `hasCollectionToday(bookletId, dateStr?) -> Promise<boolean>`
- `getDailyGrouped(dateStr?) -> Promise<DailyGroupedCollections>`
- `create({ bookletId, agentId, amount, date?, syncState?, reason?, isManual?, signatureNote? }) -> Promise<Collection>` *(emits `collections:created`)*
- `getDailyAgentSummary(agentId, dateStr?) -> Promise<AgentDailySummary>`
- `listAdjustments(query?) -> Promise<Paginated<CollectionAdjustment>>`
- `requestAdjustment({ collectionId, type?, newAmount?, reason }) -> Promise<CollectionAdjustment>` *(emits `collections:adjustment_requested`)*
- `decideAdjustment(adjustmentId, { decision, note? }) -> Promise<CollectionAdjustment>` *(emits `collections:adjusted`)*
- `syncQueued(agentId?) -> Promise<{ syncedCount, ids }>` *(emits `collections:synced`)*

## `agents.service.js` (`agentsService`)
- `list(query?) -> Promise<Paginated<AgentListItem>>`
- `getById(agentId) -> Promise<AgentDetail>`
- `create(payload) -> Promise<Agent>` *(emits `agents:updated`)*
- `update(agentId, patch) -> Promise<Agent>` *(emits `agents:updated`)*
- `resetPin(agentId, newPin?) -> Promise<Agent>`
- `getPerformance(agentId, dateStr?) -> Promise<AgentPerformance>`
- `getDailyCollections(agentId, { fromDate?, toDate? }) -> Promise<AgentDailyCollection[]>`
- `getMonthSummary(agentId, monthStr?) -> Promise<AgentMonthSummary>`
- `getEarnings(agentId, { fromDate?, toDate? }) -> Promise<CommissionBreakdown>`

## `audit.service.js` (`auditService`)
- `list(query?) -> Promise<Paginated<AuditEntry>>` *(supports actorId, action, entity, fromDate, toDate filters & search)*
- `getFilterOptions() -> Promise<{ actors, actions, entities }>`
- `listByCustomer(customerId, query?) -> Promise<Paginated<AuditEntry>>`
- `listByAgent(agentId, query?) -> Promise<Paginated<AuditEntry>>`
- `getById(id) -> Promise<AuditEntry>`
- `log(entry) -> Promise<AuditEntry>` *(emits `audit:created`)*

## `reconciliation.service.js` (`reconciliationService`)
- `getDailyBoard(dateStr?) -> Promise<ReconciliationRow[]>`
- `getDayStatus(dateStr?) -> Promise<{ date, locked, lockedCount, totalCount }>`
- `listDeposits(query?) -> Promise<Paginated<Deposit>>`
- `recordDeposit({ agentId, date, amount, reference?, slipUrl?, note?, source? }) -> Promise<{ deposit, reconciliation }>` *(emits `reconciliation:updated`)*
- `listReconciliations(query?) -> Promise<Paginated<Reconciliation>>`
- `resolveVariance(reconciliationId, { resolutionNote, status?, flagAgentShortfall? }) -> Promise<Reconciliation>` *(emits `reconciliation:updated`)*
- `getUnresolvedSummary() -> Promise<UnresolvedSummary>`
- `lockDay(dateOrRecId) -> Promise<Reconciliation | Reconciliation[]>` *(emits `reconciliation:updated`)*
- `reopenDay(dateOrRecId, { reason }) -> Promise<Reconciliation | Reconciliation[]>` *(emits `reconciliation:updated`)*

## `withdrawals.service.js` (`withdrawalsService`)
- `list(query?) -> Promise<Paginated<WithdrawalListItem>>`
- `getById(id) -> Promise<WithdrawalDetail>` *(includes continuity, ledgerSummary, withdrawalRules)*
- `preview(bookletId) -> Promise<WithdrawalPreview>`
- `createRequest({ bookletId, channel?, note?, origin? }) -> Promise<Withdrawal>` *(emits `withdrawals:updated`)*
- `decide(withdrawalId, { decision, note? }) -> Promise<Withdrawal>` *(emits `withdrawals:updated`)*
- `recordPayout(withdrawalId, { payoutReference, channel? }) -> Promise<Withdrawal>` *(emits `withdrawals:updated`)*

## `grants.service.js` (`grantsService`)
- `getPolicy() -> Promise<GrantPolicy>`
- `getPoolSummary() -> Promise<GrantPoolSummary>`
- `adjustPool({ poolAmount, cycleLabel?, note? }) -> Promise<GrantCycle>` *(emits `grants:updated`)*
- `listEligibleCustomers() -> Promise<GrantEligibilityItem[]>`
- `listApplications(query?) -> Promise<Paginated<GrantApplication>>`
- `getApplicationById(applicationId) -> Promise<GrantApplicationDetail>`
- `apply({ customerId, bookletId?, requestedAmount, purpose, notes? }) -> Promise<GrantApplication>` *(emits `grants:updated`)*
- `decideApplication(applicationId, { decision, approvedAmount?, decisionNote? }) -> Promise<GrantApplication>` *(emits `grants:updated`)*
- `recordDisbursement(applicationId, { disbursementDate?, reference }) -> Promise<GrantApplication>` *(emits `grants:updated`)*

## `reports.service.js` (`reportsService`)
All report functions accept `{ fromDate?, toDate?, agentId?, packageId? }` and return `Promise<{ rows, totals, meta? }>`.
- `dailyCollectionSummary(params?)`
- `agentPerformance(params?)`
- `collectionsByPackageAndTerm(params?)`
- `depositsAndVariances(params?)`
- `savingsPortfolio(params?)`
- `upcomingMaturities(params?)`
- `interestLiabilityEstimate(params?)`
- `withdrawalsReport(params?)`
- `commissionStatement(params?)`
- `grantPoolAndAwards(params?)`
- `customerGrowth(params?)`

## `notifications.service.js` (`notificationsService`)
- `list(query?) -> Promise<Paginated<Notification>>`
- `getUnreadCount() -> Promise<number>`
- `getOperationalSummary() -> Promise<OperationalCounts>`
- `markRead(id) -> Promise<Notification>` *(emits `notifications:updated`)*
- `markUnread(id) -> Promise<Notification>` *(emits `notifications:updated`)*
- `markAllRead() -> Promise<boolean>` *(emits `notifications:updated`)*
- `create(payload) -> Promise<Notification>` *(emits `notifications:updated`)*
- `listIssues(query?) -> Promise<Paginated<Issue>>`
- `getIssueById(issueId) -> Promise<Issue>`
- `createIssue(payload) -> Promise<Issue>` *(writes audit, emits `notifications:updated`)*
- `updateIssue(issueId, patch) -> Promise<Issue>` *(writes audit, emits `notifications:updated`)*
- `addIssueNote(issueId, text) -> Promise<Issue>` *(writes audit, emits `notifications:updated`)*
