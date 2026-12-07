import { batch, get, getAll, insert, list, update } from '../db/db.js';
import { calculateDailyAgentTotals, calculateRunningBalance } from './calculations.js';
import { delay, getActor, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function assertDateUnlocked(dateStr, agentId = '') {
  const lockedRow = getAll('reconciliations').find(
    (r) => r.date === dateStr && r.locked && (!agentId || r.agentId === agentId)
  );
  if (lockedRow) {
    throw serviceError(
      `Reconciliation day ${dateStr} is locked. Reopen the day before modifying collections.`,
      'DAY_LOCKED',
      409
    );
  }
}

function syncReconciliationExpected(agentId, dateStr) {
  const rec = getAll('reconciliations').find((r) => r.agentId === agentId && r.date === dateStr);
  if (!rec || rec.locked) return;

  const settingsMap = getSettingsMap();
  const tolerance = Math.max(0, Number(settingsMap.reconciliationRules?.toleranceAmount || 0));
  const expectedTotal = calculateDailyAgentTotals(agentId, dateStr, getAll('collections')).totalAmount;
  const depositedAmount = Number(rec.depositedAmount || 0);
  const variance = depositedAmount - expectedTotal;

  let nextStatus = rec.status;
  if (rec.status !== 'resolved') {
    if (!rec.depositId && depositedAmount === 0) {
      nextStatus = 'pending';
    } else if (Math.abs(variance) <= tolerance) {
      nextStatus = 'matched';
    } else if (variance < 0) {
      nextStatus = 'shortfall';
    } else {
      nextStatus = 'excess';
    }
  }

  update('reconciliations', rec.id, {
    expectedTotal,
    variance,
    status: nextStatus
  });
}

export const collectionsService = {
  async list(query = {}) {
    await delay();
    const {
      search = '',
      filters = {},
      sortBy = 'timestamp',
      sortDir = 'desc',
      page = 1,
      pageSize = 20
    } = query;

    const customers = new Map(getAll('customers').map((c) => [c.id, c]));
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const booklets = new Map(getAll('booklets').map((b) => [b.id, b]));
    const settingsMap = getSettingsMap();
    const pkgMap = new Map((settingsMap.packages || []).map((p) => [p.id, p.name]));

    let rows = getAll('collections').map((col) => {
      const booklet = booklets.get(col.bookletId);
      const packageId = booklet?.packageId || '';
      return {
        ...col,
        customerName: customers.get(col.customerId)?.name || 'Unknown',
        agentName: agents.get(col.agentId)?.name || 'Unknown',
        packageId,
        packageName: pkgMap.get(packageId) || packageId || '—'
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((r) =>
        String(r.id).toLowerCase().includes(q) ||
        String(r.bookletId).toLowerCase().includes(q) ||
        String(r.customerName).toLowerCase().includes(q) ||
        String(r.agentName).toLowerCase().includes(q) ||
        String(r.date).toLowerCase().includes(q)
      );
    }

    if (filters.agentId) rows = rows.filter((r) => r.agentId === filters.agentId);
    if (filters.status) rows = rows.filter((r) => r.status === filters.status);
    if (filters.syncState) rows = rows.filter((r) => r.syncState === filters.syncState);
    if (filters.packageId) rows = rows.filter((r) => r.packageId === filters.packageId);
    if (filters.customerId) rows = rows.filter((r) => r.customerId === filters.customerId);
    if (filters.bookletId) rows = rows.filter((r) => r.bookletId === filters.bookletId);
    if (filters.fromDate) rows = rows.filter((r) => r.date >= filters.fromDate);
    if (filters.toDate) rows = rows.filter((r) => r.date <= filters.toDate);

    if (sortBy) {
      rows.sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (av === bv) return 0;
        if (av === undefined || av === null) return 1;
        if (bv === undefined || bv === null) return -1;
        const cmp = typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv));
        return sortDir === 'desc' ? -cmp : cmp;
      });
    }

    const totalAmount = rows
      .filter((r) => r.status !== 'reversed')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    const total = rows.length;
    const safeSize = pageSize === Infinity || pageSize === 0 ? Math.max(1, total) : Math.max(1, Number(pageSize) || 20);
    const totalPages = Math.max(1, Math.ceil(total / safeSize));
    const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const offset = (safePage - 1) * safeSize;
    const items = pageSize === Infinity ? rows : rows.slice(offset, offset + safeSize);
    const pageTotalAmount = items
      .filter((r) => r.status !== 'reversed')
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);

    return {
      items,
      total,
      page: safePage,
      pageSize: safeSize,
      totalAmount,
      pageTotalAmount
    };
  },

  async getById(collectionId) {
    await delay();
    const col = get('collections', collectionId);
    if (!col) throw serviceError('Collection entry not found.', 'NOT_FOUND', 404);
    const booklet = get('booklets', col.bookletId);
    const customer = get('customers', col.customerId);
    const agent = get('agents', col.agentId);
    const adjustments = getAll('collectionAdjustments').filter((a) => a.collectionId === collectionId);
    const adjIds = new Set(adjustments.map((a) => a.id));

    const auditEntries = getAll('auditLog')
      .filter((entry) =>
        (entry.entity === 'collections' && entry.entityId === collectionId) ||
        (entry.entity === 'collectionAdjustments' && adjIds.has(entry.entityId))
      )
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

    return {
      ...col,
      signatureNote: col.signatureNote || (col.syncState === 'manual' ? 'Manual admin entry (audit logged)' : 'Customer signed & booklet stamped'),
      booklet,
      customer,
      agent,
      adjustments,
      auditEntries
    };
  },

  async hasCollectionToday(bookletId, dateStr = new Date().toISOString().slice(0, 10)) {
    await delay(0);
    return getAll('collections').some(
      (c) => c.bookletId === bookletId && c.date === dateStr && c.status !== 'reversed'
    );
  },

  /**
   * Group a date's collection entries by field agent with totals vs daily target.
   */
  async getDailyGrouped(dateStr = new Date().toISOString().slice(0, 10)) {
    await delay();
    const agents = getAll('agents');
    const customers = new Map(getAll('customers').map((c) => [c.id, c]));
    const recs = new Map(
      getAll('reconciliations')
        .filter((r) => r.date === dateStr)
        .map((r) => [r.agentId, r])
    );

    const dayEntries = getAll('collections')
      .filter((c) => c.date === dateStr)
      .sort((a, b) => String(b.timestamp).localeCompare(String(a.timestamp)));

    let grandTotal = 0;
    let totalVisits = 0;
    let totalTarget = 0;

    const groups = agents.map((agent) => {
      const entries = dayEntries
        .filter((c) => c.agentId === agent.id)
        .map((c) => ({
          ...c,
          customerName: customers.get(c.customerId)?.name || 'Unknown'
        }));
      const valid = entries.filter((c) => c.status !== 'reversed');
      const totalAmount = valid.reduce((s, c) => s + Number(c.amount || 0), 0);
      const visits = valid.length;
      const dailyTarget = Number(agent.dailyTarget || 0);
      const progressPercent = dailyTarget > 0 ? Math.round((totalAmount / dailyTarget) * 100) : 0;
      const rec = recs.get(agent.id);

      grandTotal += totalAmount;
      totalVisits += visits;
      if (agent.status === 'active') totalTarget += dailyTarget;

      return {
        agentId: agent.id,
        agentName: agent.name,
        zone: agent.zone,
        dailyTarget,
        totalAmount,
        visits,
        progressPercent,
        locked: Boolean(rec?.locked),
        entries
      };
    });

    const isDayLocked = groups.some((g) => g.locked);

    return {
      date: dateStr,
      grandTotal,
      totalVisits,
      totalTarget,
      isDayLocked,
      groups
    };
  },

  /**
   * Record a new cash collection entry against a booklet and propagate balances/reconciliations atomically.
   */
  async create({
    bookletId,
    agentId,
    amount,
    date = new Date().toISOString().slice(0, 10),
    syncState = 'synced',
    reason = '',
    isManual = false,
    signatureNote = ''
  }) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    if (booklet.status !== 'active' && booklet.status !== 'matured') {
      throw serviceError(`Cannot collect on a booklet with status "${booklet.status}".`, 'INVALID_STATE', 409);
    }

    const resolvedAgentId = agentId || booklet.assignedAgentId;
    assertDateUnlocked(date, resolvedAgentId);

    if (isManual && (!reason || !String(reason).trim())) {
      throw serviceError('A reason is required for manual admin collection entries.', 'VALIDATION_ERROR', 400);
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      throw serviceError('Collection amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const settingsMap = getSettingsMap();
    const rules = settingsMap.collectionRules || {};
    if (rules.minAmount && numAmount < Number(rules.minAmount)) {
      throw serviceError(`Minimum collection amount is ${rules.minAmount}.`, 'VALIDATION_ERROR', 400);
    }
    if (rules.maxAmount && numAmount > Number(rules.maxAmount)) {
      throw serviceError(`Maximum collection amount is ${rules.maxAmount}.`, 'VALIDATION_ERROR', 400);
    }

    const pkg = (settingsMap.packages || []).find((p) => p.id === booklet.packageId);
    if (pkg?.minDailyAmount && numAmount < Number(pkg.minDailyAmount)) {
      throw serviceError(`Minimum daily amount for ${pkg.name} is ${pkg.minDailyAmount}.`, 'VALIDATION_ERROR', 400);
    }
    if (pkg?.maxDailyAmount && numAmount > Number(pkg.maxDailyAmount)) {
      throw serviceError(`Maximum daily amount for ${pkg.name} is ${pkg.maxDailyAmount}.`, 'VALIDATION_ERROR', 400);
    }
    if (pkg?.dailyCeiling && numAmount > Number(pkg.dailyCeiling)) {
      throw serviceError(`Exceeds ${pkg.name} daily ceiling of ${pkg.dailyCeiling}.`, 'VALIDATION_ERROR', 400);
    }
    if (!isManual && rules.requireStampNote && (!signatureNote || !String(signatureNote).trim())) {
      throw serviceError('A physical booklet stamp note is required by collection rules.', 'VALIDATION_ERROR', 400);
    }

    const entry = batch(() => {
      const col = insert('collections', {
        id: nextEntityId('col'),
        bookletId,
        customerId: booklet.customerId,
        agentId: resolvedAgentId,
        amount: numAmount,
        date,
        timestamp: new Date().toISOString(),
        status: 'posted',
        syncState: isManual ? 'manual' : syncState,
        note: String(reason || '').trim(),
        signatureNote: signatureNote || (isManual ? 'Manual admin entry (audit logged)' : 'Customer signed & booklet stamped')
      });

      const bookletCollections = getAll('collections').filter((c) => c.bookletId === bookletId);
      const nextBalance = calculateRunningBalance(bookletId, bookletCollections);
      update('booklets', bookletId, { balance: nextBalance });

      syncReconciliationExpected(resolvedAgentId, date);

      recordAudit({
        action: isManual ? 'collections.manual_create' : 'collections.create',
        entity: 'collections',
        entityId: col.id,
        after: col
      });

      return col;
    });

    publish('collections:created', entry);
    return entry;
  },

  async getDailyAgentSummary(agentId, dateStr = new Date().toISOString().slice(0, 10)) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const allCollections = getAll('collections');
    const summary = calculateDailyAgentTotals(agentId, dateStr, allCollections);
    return {
      agentId,
      agentName: agent.name,
      date: dateStr,
      dailyTarget: agent.dailyTarget,
      ...summary
    };
  },

  async listAdjustments(query = {}) {
    await delay();
    const res = list('collectionAdjustments', {
      sortBy: 'createdAt',
      sortDir: 'desc',
      ...query
    });
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const collections = new Map(getAll('collections').map((c) => [c.id, c]));
    const customers = new Map(getAll('customers').map((c) => [c.id, c]));

    res.items = res.items.map((adj) => {
      const orig = collections.get(adj.collectionId);
      return {
        ...adj,
        agentName: agents.get(adj.agentId)?.name || 'Unknown',
        customerName: orig ? (customers.get(orig.customerId)?.name || 'Unknown') : 'Unknown',
        collectionDate: orig?.date || ''
      };
    });
    return res;
  },

  /**
   * Request an edit or reversal on a submitted collection (requires Manager approval; original entry preserved).
   */
  async requestAdjustment({ collectionId, type = 'reversal', newAmount = 0, reason = '' }) {
    await delay();
    const col = get('collections', collectionId);
    if (!col) throw serviceError('Collection entry not found.', 'NOT_FOUND', 404);
    if (col.status === 'reversed') {
      throw serviceError('Reversed collection entries cannot be modified.', 'INVALID_STATE', 409);
    }
    assertDateUnlocked(col.date, col.agentId);

    if (!reason || !String(reason).trim()) {
      throw serviceError('A reason is required for collection adjustments.', 'VALIDATION_ERROR', 400);
    }
    const rules = getSettingsMap().collectionRules || {};
    if (rules.allowedEditWindowHours && Number(rules.allowedEditWindowHours) > 0 && col.timestamp) {
      const elapsedHours = (Date.now() - new Date(col.timestamp).getTime()) / (1000 * 60 * 60);
      if (elapsedHours > Number(rules.allowedEditWindowHours)) {
        throw serviceError(
          `Adjustment window of ${rules.allowedEditWindowHours} hours has expired for this entry.`,
          'WINDOW_EXPIRED',
          409
        );
      }
    }
    if (type === 'edit' && (!Number.isFinite(Number(newAmount)) || Number(newAmount) <= 0)) {
      throw serviceError('Edited amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const adj = batch(() => {
      update('collections', collectionId, { status: 'pending-adjustment' });
      const created = insert('collectionAdjustments', {
        id: nextEntityId('adj'),
        collectionId,
        bookletId: col.bookletId,
        agentId: col.agentId,
        type,
        originalAmount: col.amount,
        newAmount: type === 'reversal' ? 0 : Number(newAmount),
        reason: String(reason).trim(),
        status: 'pending',
        requestedBy: actor.actorId,
        decidedBy: null,
        createdAt: new Date().toISOString(),
        decidedAt: null
      });
      recordAudit({
        action: 'collections.adjust_request',
        entity: 'collectionAdjustments',
        entityId: created.id,
        after: created
      });
      return created;
    });

    publish('collections:adjustment_requested', adj);
    return adj;
  },

  /**
   * Approve or decline a pending collection adjustment without ever deleting the original ledger record.
   */
  async decideAdjustment(adjustmentId, { decision, note = '' }) {
    await delay();
    const adj = get('collectionAdjustments', adjustmentId);
    if (!adj) throw serviceError('Adjustment request not found.', 'NOT_FOUND', 404);
    if (adj.status !== 'pending') {
      throw serviceError('Adjustment request has already been decided.', 'INVALID_STATE', 409);
    }
    if (decision !== 'approved' && decision !== 'declined') {
      throw serviceError('Decision must be "approved" or "declined".', 'VALIDATION_ERROR', 400);
    }

    const col = get('collections', adj.collectionId);
    if (!col) throw serviceError('Original collection entry missing.', 'NOT_FOUND', 404);
    assertDateUnlocked(col.date, col.agentId);

    const actor = getActor();
    const updated = batch(() => {
      const beforeCol = { ...col };
      if (decision === 'approved') {
        if (adj.type === 'reversal') {
          update('collections', col.id, { status: 'reversed', adjustmentId: adj.id });
        } else {
          update('collections', col.id, {
            originalAmount: col.originalAmount ?? col.amount,
            amount: Number(adj.newAmount),
            status: 'adjusted',
            adjustmentId: adj.id
          });
        }
        const bookletCols = getAll('collections').filter((c) => c.bookletId === col.bookletId);
        const nextBalance = calculateRunningBalance(col.bookletId, bookletCols);
        update('booklets', col.bookletId, { balance: nextBalance });
        syncReconciliationExpected(col.agentId, col.date);
      } else {
        update('collections', col.id, { status: col.originalAmount ? 'adjusted' : 'posted' });
      }

      const nextAdj = update('collectionAdjustments', adjustmentId, {
        status: decision,
        decisionNote: String(note || '').trim(),
        decidedBy: actor.actorId,
        decidedAt: new Date().toISOString()
      });

      recordAudit({
        action: 'collections.reverse_approve',
        entity: 'collectionAdjustments',
        entityId: adjustmentId,
        before: { adjustment: adj, collection: beforeCol },
        after: { adjustment: nextAdj, collection: get('collections', col.id) }
      });

      return nextAdj;
    });

    publish('collections:adjusted', updated);
    return updated;
  },

  /**
   * Mark all locally queued offline collection entries for an agent as synced.
   */
  async syncQueued(agentId) {
    await delay();
    const queued = getAll('collections').filter(
      (c) => (!agentId || c.agentId === agentId) && c.syncState === 'queued'
    );
    if (queued.length === 0) {
      return { syncedCount: 0, ids: [] };
    }
    const ids = batch(() => {
      const syncedIds = [];
      for (const col of queued) {
        update('collections', col.id, { syncState: 'synced' });
        syncedIds.push(col.id);
      }
      recordAudit({
        action: 'collections.sync_queued',
        entity: 'collections',
        entityId: agentId || 'all',
        after: { syncedCount: syncedIds.length, ids: syncedIds }
      });
      return syncedIds;
    });
    publish('collections:synced', { agentId, syncedCount: ids.length, ids });
    return { syncedCount: ids.length, ids };
  }
};
