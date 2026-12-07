import dayjs from 'dayjs';
import { batch, get, getAll, insert, update } from '../db/db.js';
import { calculateDailyAgentTotals } from './calculations.js';
import { delay, getActor, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function isDateString(val) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(val || ''));
}

function isAutoLockedDate(dateStr, settingsMap) {
  const days = Number(settingsMap?.reconciliationRules?.autoLockAfterDays || 0);
  if (!days || days <= 0 || !isDateString(dateStr)) return false;
  return dayjs().startOf('day').diff(dayjs(dateStr).startOf('day'), 'day') >= days;
}

function classifyVarianceStatus(variance, settingsMap) {
  const tol = Math.max(0, Number(settingsMap?.reconciliationRules?.toleranceAmount || 0));
  if (Math.abs(variance) <= tol) return 'matched';
  return variance < 0 ? 'shortfall' : 'excess';
}

export const reconciliationService = {
  /**
   * Return the daily reconciliation rows (array) for all agents on dateStr.
   */
  async getDailyBoard(dateStr = new Date().toISOString().slice(0, 10)) {
    await delay();
    const agents = getAll('agents');
    const collections = getAll('collections');
    const reconciliations = getAll('reconciliations').filter((r) => r.date === dateStr);
    const deposits = new Map(
      getAll('deposits')
        .filter((d) => d.date === dateStr)
        .map((d) => [d.agentId, d])
    );

    const settingsMap = getSettingsMap();
    const autoLocked = isAutoLockedDate(dateStr, settingsMap);

    return agents.map((agent) => {
      const existingRec = reconciliations.find((r) => r.agentId === agent.id);
      const totals = calculateDailyAgentTotals(agent.id, dateStr, collections);
      const agentDeposit = deposits.get(agent.id) || null;
      const expectedTotal = totals.totalAmount;
      const depositedAmount = agentDeposit ? Number(agentDeposit.amount) : Number(existingRec?.depositedAmount || 0);
      const variance = depositedAmount - expectedTotal;
      const locked = existingRec?.reopened ? Boolean(existingRec.locked) : Boolean(existingRec?.locked || autoLocked);

      const base = existingRec
        ? { ...existingRec, locked }
        : {
            id: null,
            agentId: agent.id,
            date: dateStr,
            expectedTotal,
            depositedAmount,
            depositId: agentDeposit?.id || null,
            variance,
            status: agentDeposit ? classifyVarianceStatus(variance, settingsMap) : 'pending',
            locked,
            resolutionNote: '',
            flaggedAsShortfall: false,
            agentDebtAmount: 0
          };

      return {
        ...base,
        agentName: agent.name,
        zone: agent.zone,
        depositReference: agentDeposit?.reference || '',
        depositNote: agentDeposit?.note || '',
        slipUrl: agentDeposit?.slipUrl || ''
      };
    });
  },

  async getDayStatus(dateStr = new Date().toISOString().slice(0, 10)) {
    await delay(0);
    const rows = getAll('reconciliations').filter((r) => r.date === dateStr);
    const lockedCount = rows.filter((r) => r.locked).length;
    return {
      date: dateStr,
      locked: lockedCount > 0,
      lockedCount,
      totalCount: rows.length
    };
  },

  async listDeposits(query = {}) {
    await delay();
    const { filters = {}, sortBy = 'date', sortDir = 'desc', page = 1, pageSize = 20 } = query;
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    let rows = getAll('deposits').map((d) => ({
      ...d,
      agentName: agents.get(d.agentId)?.name || 'Unknown'
    }));

    if (filters.agentId) rows = rows.filter((r) => r.agentId === filters.agentId);
    if (filters.fromDate) rows = rows.filter((r) => r.date >= filters.fromDate);
    if (filters.toDate) rows = rows.filter((r) => r.date <= filters.toDate);

    rows.sort((a, b) => {
      const av = a[sortBy];
      const bv = b[sortBy];
      const cmp = String(av ?? '').localeCompare(String(bv ?? ''));
      return sortDir === 'desc' ? -cmp : cmp;
    });

    const total = rows.length;
    const safeSize = Math.max(1, Number(pageSize) || 20);
    const safePage = Math.min(Math.max(1, Number(page) || 1), Math.max(1, Math.ceil(total / safeSize)));
    const offset = (safePage - 1) * safeSize;
    return { items: rows.slice(offset, offset + safeSize), total, page: safePage, pageSize: safeSize };
  },

  /**
   * Record a bank deposit (manual in Phase 1; source param structured for future bank feed integration).
   */
  async recordDeposit({ agentId, date, amount, reference = '', slipUrl = '', note = '', source = 'manual' }) {
    await delay();
    if (!get('agents', agentId)) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    if (!date) throw serviceError('Deposit date is required.', 'VALIDATION_ERROR', 400);

    const settingsMap = getSettingsMap();
    const existingRec = getAll('reconciliations').find((r) => r.agentId === agentId && r.date === date);
    if (existingRec?.locked || (!existingRec?.reopened && isAutoLockedDate(date, settingsMap))) {
      throw serviceError(`Day ${date} is locked. Reopen before recording a deposit.`, 'DAY_LOCKED', 409);
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      throw serviceError('Deposit amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const expectedTotal = calculateDailyAgentTotals(agentId, date, getAll('collections')).totalAmount;
    const variance = numAmount - expectedTotal;
    const status = classifyVarianceStatus(variance, settingsMap);

    const result = batch(() => {
      const deposit = insert('deposits', {
        id: nextEntityId('dep'),
        agentId,
        date,
        amount: numAmount,
        reference: String(reference).trim(),
        slipUrl: String(slipUrl || ''),
        note: String(note || '').trim(),
        source,
        recordedBy: actor.actorId,
        createdAt: new Date().toISOString()
      });

      const rec = existingRec
        ? update('reconciliations', existingRec.id, {
            expectedTotal,
            depositedAmount: numAmount,
            depositId: deposit.id,
            variance,
            status,
            resolutionNote: String(note || '').trim() || existingRec.resolutionNote
          })
        : insert('reconciliations', {
            id: nextEntityId('rec'),
            agentId,
            date,
            expectedTotal,
            depositedAmount: numAmount,
            depositId: deposit.id,
            variance,
            status,
            locked: false,
            resolutionNote: String(note || '').trim(),
            resolvedBy: null,
            flaggedAsShortfall: false,
            agentDebtAmount: 0
          });

      recordAudit({
        action: 'reconciliation.deposit_record',
        entity: 'deposits',
        entityId: deposit.id,
        after: { deposit, reconciliationId: rec.id }
      });

      return { deposit, reconciliation: rec };
    });

    publish('reconciliation:updated', result);
    return result;
  },

  async listReconciliations(query = {}) {
    await delay();
    const {
      search = '',
      filters = {},
      sortBy = 'date',
      sortDir = 'desc',
      page = 1,
      pageSize = 20
    } = query;

    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    let rows = getAll('reconciliations').map((r) => ({
      ...r,
      agentName: agents.get(r.agentId)?.name || 'Unknown'
    }));

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((r) =>
        String(r.agentName).toLowerCase().includes(q) ||
        String(r.date).toLowerCase().includes(q) ||
        String(r.resolutionNote || '').toLowerCase().includes(q)
      );
    }

    if (filters.agentId) rows = rows.filter((r) => r.agentId === filters.agentId);
    if (filters.status) rows = rows.filter((r) => r.status === filters.status);
    if (filters.fromDate) rows = rows.filter((r) => r.date >= filters.fromDate);
    if (filters.toDate) rows = rows.filter((r) => r.date <= filters.toDate);
    if (filters.unresolvedOnly) {
      rows = rows.filter((r) => r.status === 'shortfall' || r.status === 'excess' || r.status === 'pending');
    }

    if (sortBy) {
      rows.sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
        if (av === bv) return 0;
        const cmp = typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av ?? '').localeCompare(String(bv ?? ''));
        return sortDir === 'desc' ? -cmp : cmp;
      });
    }

    const total = rows.length;
    const safeSize = pageSize === Infinity || pageSize === 0 ? Math.max(1, total) : Math.max(1, Number(pageSize) || 20);
    const safePage = Math.min(Math.max(1, Number(page) || 1), Math.max(1, Math.ceil(total / safeSize)));
    const offset = (safePage - 1) * safeSize;

    return {
      items: pageSize === Infinity ? rows : rows.slice(offset, offset + safeSize),
      total,
      page: safePage,
      pageSize: safeSize
    };
  },

  /**
   * Resolve a variance or flag an agent shortfall using reconciliationRules from Settings.
   */
  async resolveVariance(reconciliationId, { resolutionNote = '', status = 'resolved', flagAgentShortfall = false }) {
    await delay();
    const existing = get('reconciliations', reconciliationId);
    if (!existing) throw serviceError('Reconciliation record not found.', 'NOT_FOUND', 404);
    if (existing.locked) throw serviceError('Day is locked and cannot be edited.', 'LOCKED', 409);
    if (!resolutionNote || !String(resolutionNote).trim()) {
      throw serviceError('A resolution note is required.', 'VALIDATION_ERROR', 400);
    }

    const settingsMap = getSettingsMap();
    const rules = settingsMap.reconciliationRules || {};
    const debtTrackingEnabled = rules.shortfallHandling === 'track_agent_debt'
      || rules.shortfallHandling === 'agent_debt'
      || Boolean(rules.allowAgentDebtTracking);
    const isShortfall = Number(existing.variance || 0) < 0;
    const shouldTrackDebt = debtTrackingEnabled && isShortfall && (flagAgentShortfall || status === 'shortfall');

    const actor = getActor();
    const updated = update('reconciliations', reconciliationId, {
      status,
      resolutionNote: String(resolutionNote).trim(),
      flaggedAsShortfall: Boolean(flagAgentShortfall || status === 'shortfall'),
      agentDebtAmount: shouldTrackDebt ? Math.abs(Number(existing.variance || 0)) : 0,
      resolvedBy: actor.actorId,
      resolvedAt: new Date().toISOString()
    });

    recordAudit({
      action: 'reconciliation.resolve',
      entity: 'reconciliations',
      entityId: reconciliationId,
      before: existing,
      after: updated
    });
    publish('reconciliation:updated', updated);
    return updated;
  },

  /**
   * Summary of unresolved variances and per-agent shortfall debt balances (driven by Settings).
   */
  async getUnresolvedSummary() {
    await delay();
    const settingsMap = getSettingsMap();
    const rules = settingsMap.reconciliationRules || {};
    const debtTrackingEnabled = rules.shortfallHandling === 'track_agent_debt'
      || rules.shortfallHandling === 'agent_debt'
      || Boolean(rules.allowAgentDebtTracking);

    const all = getAll('reconciliations');
    const agents = getAll('agents');
    const shortfalls = all.filter((r) => r.status === 'shortfall');
    const excesses = all.filter((r) => r.status === 'excess');
    const pending = all.filter((r) => r.status === 'pending');

    const agentShortfallBalances = agents.map((agent) => {
      const agentShorts = shortfalls.filter((r) => r.agentId === agent.id);
      const debtFromTracked = all
        .filter((r) => r.agentId === agent.id && Number(r.agentDebtAmount || 0) > 0)
        .reduce((s, r) => s + Number(r.agentDebtAmount || 0), 0);
      const rawShortfall = agentShorts.reduce((s, r) => s + Math.abs(Number(r.variance || 0)), 0);
      return {
        agentId: agent.id,
        agentName: agent.name,
        shortfallCount: agentShorts.length,
        debtBalance: debtTrackingEnabled ? (debtFromTracked || rawShortfall) : 0,
        flaggedAmount: rawShortfall
      };
    });

    return {
      shortfallHandling: rules.shortfallHandling || 'flag_only',
      debtTrackingEnabled,
      unresolvedCount: shortfalls.length + excesses.length + pending.length,
      shortfallCount: shortfalls.length,
      excessCount: excesses.length,
      pendingCount: pending.length,
      totalShortfallVariance: shortfalls.reduce((s, r) => s + Number(r.variance || 0), 0),
      totalExcessVariance: excesses.reduce((s, r) => s + Number(r.variance || 0), 0),
      agentShortfallBalances
    };
  },

  /**
   * Lock either a full YYYY-MM-DD date across all agents, or a single reconciliation record ID.
   */
  async lockDay(dateOrRecId) {
    await delay();
    if (isDateString(dateOrRecId)) {
      const dateStr = dateOrRecId;
      const agents = getAll('agents');
      const collections = getAll('collections');

      const lockedRows = batch(() => {
        const res = [];
        for (const agent of agents) {
          const existing = getAll('reconciliations').find((r) => r.agentId === agent.id && r.date === dateStr);
          if (existing) {
            res.push(update('reconciliations', existing.id, { locked: true }));
          } else {
            const expectedTotal = calculateDailyAgentTotals(agent.id, dateStr, collections).totalAmount;
            res.push(insert('reconciliations', {
              id: nextEntityId('rec'),
              agentId: agent.id,
              date: dateStr,
              expectedTotal,
              depositedAmount: 0,
              depositId: null,
              variance: -expectedTotal,
              status: expectedTotal === 0 ? 'matched' : 'pending',
              locked: true,
              resolutionNote: '',
              resolvedBy: null
            }));
          }
        }
        recordAudit({
          action: 'reconciliation.lock',
          entity: 'reconciliations',
          entityId: dateStr,
          after: { date: dateStr, locked: true }
        });
        return res;
      });
      publish('reconciliation:updated', { date: dateStr, locked: true });
      return lockedRows;
    }

    const existing = get('reconciliations', dateOrRecId);
    if (!existing) throw serviceError('Reconciliation record not found.', 'NOT_FOUND', 404);
    const updated = update('reconciliations', dateOrRecId, { locked: true });
    recordAudit({ action: 'reconciliation.lock', entity: 'reconciliations', entityId: dateOrRecId, after: { locked: true } });
    publish('reconciliation:updated', updated);
    return updated;
  },

  /**
   * Reopen a locked day (date string or reconciliation ID) with a mandatory audit reason.
   */
  async reopenDay(dateOrRecId, { reason = '' } = {}) {
    await delay();
    if (!reason || !String(reason).trim()) {
      throw serviceError('A reason is required to reopen a locked reconciliation day.', 'VALIDATION_ERROR', 400);
    }

    if (isDateString(dateOrRecId)) {
      const dateStr = dateOrRecId;
      const rows = getAll('reconciliations').filter((r) => r.date === dateStr && r.locked);
      if (rows.length === 0) throw serviceError(`Day ${dateStr} is not locked.`, 'INVALID_STATE', 409);

      const updatedRows = batch(() => {
        const res = rows.map((r) =>
          update('reconciliations', r.id, { locked: false, reopenReason: String(reason).trim() })
        );
        recordAudit({
          action: 'reconciliation.reopen',
          entity: 'reconciliations',
          entityId: dateStr,
          before: { locked: true },
          after: { locked: false, reason: String(reason).trim() }
        });
        return res;
      });
      publish('reconciliation:updated', { date: dateStr, locked: false });
      return updatedRows;
    }

    const existing = get('reconciliations', dateOrRecId);
    if (!existing) throw serviceError('Reconciliation record not found.', 'NOT_FOUND', 404);
    const updated = update('reconciliations', dateOrRecId, {
      locked: false,
      reopenReason: String(reason).trim()
    });
    recordAudit({
      action: 'reconciliation.reopen',
      entity: 'reconciliations',
      entityId: dateOrRecId,
      before: { locked: true },
      after: { locked: false, reason: String(reason).trim() }
    });
    publish('reconciliation:updated', updated);
    return updated;
  }
};
