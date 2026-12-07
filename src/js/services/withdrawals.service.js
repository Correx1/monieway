import { batch, get, getAll, insert, update } from '../db/db.js';
import { calculateBookletInterest, calculateContinuity } from './calculations.js';
import { delay, getActor, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function resolveOrigin(row) {
  if (row.origin) return row.origin;
  if (row.requestedBy === row.customerId) return 'customer';
  if (String(row.requestedBy || '').startsWith('agt-')) return 'agent';
  return 'staff';
}

export const withdrawalsService = {
  async list(query = {}) {
    await delay();
    const {
      search = '',
      filters = {},
      sortBy = 'createdAt',
      sortDir = 'desc',
      page = 1,
      pageSize = 20
    } = query;

    const customers = new Map(getAll('customers').map((c) => [c.id, c]));
    const booklets = new Map(getAll('booklets').map((b) => [b.id, b]));
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));

    let rows = getAll('withdrawals').map((w) => {
      const cus = customers.get(w.customerId);
      const booklet = booklets.get(w.bookletId);
      const agentId = booklet?.assignedAgentId || cus?.agentId || '';
      return {
        ...w,
        customerName: cus?.name || 'Unknown',
        agentId,
        agentName: agents.get(agentId)?.name || 'Unassigned',
        packageId: booklet?.packageId || '',
        origin: resolveOrigin(w)
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((r) =>
        String(r.id).toLowerCase().includes(q) ||
        String(r.bookletId).toLowerCase().includes(q) ||
        String(r.customerName).toLowerCase().includes(q) ||
        String(r.agentName).toLowerCase().includes(q) ||
        String(r.payoutReference || '').toLowerCase().includes(q)
      );
    }

    if (filters.status) rows = rows.filter((r) => r.status === filters.status);
    if (filters.type) rows = rows.filter((r) => r.type === filters.type);
    if (filters.agentId) rows = rows.filter((r) => r.agentId === filters.agentId);
    if (filters.customerId) rows = rows.filter((r) => r.customerId === filters.customerId);
    if (filters.fromDate) rows = rows.filter((r) => String(r.createdAt).slice(0, 10) >= filters.fromDate);
    if (filters.toDate) rows = rows.filter((r) => String(r.createdAt).slice(0, 10) <= filters.toDate);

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
    const totalPages = Math.max(1, Math.ceil(total / safeSize));
    const safePage = Math.min(Math.max(1, Number(page) || 1), totalPages);
    const offset = (safePage - 1) * safeSize;

    return {
      items: pageSize === Infinity ? rows : rows.slice(offset, offset + safeSize),
      total,
      page: safePage,
      pageSize: safeSize
    };
  },

  async getById(id) {
    await delay();
    const row = get('withdrawals', id);
    if (!row) throw serviceError('Withdrawal request not found.', 'NOT_FOUND', 404);

    const customer = get('customers', row.customerId);
    const booklet = get('booklets', row.bookletId);
    const agentId = booklet?.assignedAgentId || customer?.agentId || '';
    const agent = agentId ? get('agents', agentId) : null;
    const settingsMap = getSettingsMap();

    const bookletCols = getAll('collections')
      .filter((c) => c.bookletId === row.bookletId)
      .sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const validCols = bookletCols.filter((c) => c.status !== 'reversed');
    const continuity = booklet ? calculateContinuity(booklet, bookletCols, settingsMap) : null;

    return {
      ...row,
      origin: resolveOrigin(row),
      customer,
      agent,
      booklet,
      continuity,
      withdrawalRules: settingsMap.withdrawalRules || {},
      ledgerSummary: {
        entriesCount: validCols.length,
        totalCollected: validCols.reduce((s, c) => s + Number(c.amount || 0), 0),
        firstDate: validCols.length > 0 ? validCols[validCols.length - 1].date : null,
        lastDate: validCols.length > 0 ? validCols[0].date : null,
        recentEntries: validCols.slice(0, 5)
      }
    };
  },

  async preview(bookletId) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    const collections = getAll('collections').filter((c) => c.bookletId === bookletId);
    const calc = calculateBookletInterest(booklet, collections, settingsMap);
    return {
      bookletId,
      type: calc.isMatured ? 'matured' : 'early',
      channel: settingsMap.withdrawalRules?.payoutChannel || 'transfer',
      ...calc
    };
  },

  async createRequest({ bookletId, channel = '', note = '', origin = '' }) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    if (booklet.status !== 'active' && booklet.status !== 'matured') {
      throw serviceError(`Cannot withdraw from a booklet with status "${booklet.status}".`, 'INVALID_STATE', 409);
    }

    const dupPending = getAll('withdrawals').some(
      (w) => w.bookletId === bookletId && w.status === 'pending'
    );
    if (dupPending) {
      throw serviceError('A pending withdrawal request already exists for this booklet.', 'DUPLICATE', 409);
    }

    const settingsMap = getSettingsMap();
    const collections = getAll('collections').filter((c) => c.bookletId === bookletId);
    const calc = calculateBookletInterest(booklet, collections, settingsMap);
    if (calc.principal <= 0) {
      throw serviceError('Booklet has no withdrawable principal balance.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const resolvedOrigin = origin || (
      actor.actorId === booklet.customerId
        ? 'customer'
        : String(actor.actorId).startsWith('agt-')
          ? 'agent'
          : 'staff'
    );

    const wRules = settingsMap.withdrawalRules || {};
    if (resolvedOrigin === 'customer' && wRules.enabledForCustomerPortal === false) {
      throw serviceError('Customer portal withdrawal requests are currently disabled in Settings.', 'FORBIDDEN', 403);
    }

    const chosenChannel = channel || wRules.payoutChannel || 'transfer';
    if (Array.isArray(wRules.payoutChannels) && wRules.payoutChannels.length > 0 && !wRules.payoutChannels.includes(chosenChannel)) {
      throw serviceError(`Payout channel "${chosenChannel}" is not enabled in Settings.`, 'VALIDATION_ERROR', 400);
    }

    const autoApproved = wRules.requireManagerApproval === false;

    const created = insert('withdrawals', {
      id: nextEntityId('wdr'),
      bookletId,
      customerId: booklet.customerId,
      type: calc.isMatured ? 'matured' : 'early',
      principal: calc.principal,
      interestEarned: calc.interestEarned,
      interestForfeited: calc.interestForfeited,
      fee: calc.fee,
      payable: calc.payable,
      channel: chosenChannel,
      note: String(note || '').trim(),
      origin: resolvedOrigin,
      payoutReference: '',
      status: autoApproved ? 'approved' : 'pending',
      requestedBy: actor.actorId,
      decidedBy: autoApproved ? actor.actorId : null,
      createdAt: new Date().toISOString()
    });

    recordAudit({ action: 'withdrawals.create', entity: 'withdrawals', entityId: created.id, after: created });
    publish('withdrawals:updated', created);
    return created;
  },

  async decide(withdrawalId, { decision, note = '' }) {
    await delay();
    const existing = get('withdrawals', withdrawalId);
    if (!existing) throw serviceError('Withdrawal request not found.', 'NOT_FOUND', 404);
    if (existing.status !== 'pending') throw serviceError('Withdrawal already decided.', 'INVALID_STATE', 409);
    if (decision !== 'approved' && decision !== 'declined') {
      throw serviceError('Decision must be "approved" or "declined".', 'VALIDATION_ERROR', 400);
    }
    if (decision === 'declined' && (!note || !String(note).trim())) {
      throw serviceError('A reason is required when declining a withdrawal request.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const updated = update('withdrawals', withdrawalId, {
      status: decision,
      decisionNote: String(note || '').trim(),
      decidedBy: actor.actorId,
      decidedAt: new Date().toISOString()
    });
    recordAudit({ action: 'withdrawals.approve', entity: 'withdrawals', entityId: withdrawalId, before: existing, after: updated });
    publish('withdrawals:updated', updated);
    return updated;
  },

  async recordPayout(withdrawalId, { payoutReference = '', channel = '' }) {
    await delay();
    const existing = get('withdrawals', withdrawalId);
    if (!existing) throw serviceError('Withdrawal request not found.', 'NOT_FOUND', 404);
    if (existing.status !== 'approved') throw serviceError('Only approved withdrawals can be paid out.', 'INVALID_STATE', 409);
    if (!payoutReference || !String(payoutReference).trim()) {
      throw serviceError('A payout reference is required.', 'VALIDATION_ERROR', 400);
    }

    const updated = batch(() => {
      const w = update('withdrawals', withdrawalId, {
        status: 'paid',
        payoutReference: String(payoutReference).trim(),
        channel: channel || existing.channel,
        paidAt: new Date().toISOString()
      });
      update('booklets', existing.bookletId, { status: 'withdrawn', balance: 0 });
      recordAudit({ action: 'withdrawals.payout', entity: 'withdrawals', entityId: withdrawalId, before: existing, after: w });
      return w;
    });
    publish('withdrawals:updated', updated);
    return updated;
  }
};
