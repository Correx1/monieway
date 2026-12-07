import { batch, get, getAll, insert, list, update } from '../db/db.js';
import { calculateMaturityDate, evaluateGrantEligibility } from './calculations.js';
import { delay, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function normalizePhone(phone) {
  return String(phone || '').replace(/\s+/g, '').trim();
}

export const customersService = {
  async list(query = {}) {
    await delay();
    const {
      search = '',
      filters = {},
      sortBy = '',
      sortDir = 'asc',
      page = 1,
      pageSize = 20
    } = query;

    const allAgents = new Map(getAll('agents').map((a) => [a.id, a]));
    const allBooklets = getAll('booklets');
    const bookletsByCustomer = new Map();
    for (const b of allBooklets) {
      if (!b.customerId) continue;
      if (!bookletsByCustomer.has(b.customerId)) bookletsByCustomer.set(b.customerId, []);
      bookletsByCustomer.get(b.customerId).push(b);
    }

    let rows = getAll('customers').map((c) => {
      const cusBooklets = bookletsByCustomer.get(c.id) || [];
      const totalBalance = cusBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
      return {
        ...c,
        agentName: allAgents.get(c.agentId)?.name || 'Unassigned',
        bookletCount: cusBooklets.length,
        bookletIds: cusBooklets.map((b) => b.id),
        packageIds: Array.from(new Set(cusBooklets.map((b) => b.packageId).filter(Boolean))),
        totalBalance
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((c) =>
        String(c.id).toLowerCase().includes(q) ||
        String(c.name).toLowerCase().includes(q) ||
        String(c.phone).toLowerCase().includes(q) ||
        String(c.address || '').toLowerCase().includes(q) ||
        c.bookletIds.some((bid) => String(bid).toLowerCase().includes(q))
      );
    }

    if (filters.agentId) {
      rows = rows.filter((c) => c.agentId === filters.agentId);
    }
    if (filters.status) {
      rows = rows.filter((c) => c.status === filters.status);
    }
    if (filters.packageId) {
      rows = rows.filter((c) => c.packageIds.includes(filters.packageId));
    }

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
    const customer = get('customers', id);
    if (!customer) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    const agent = customer.agentId ? get('agents', customer.agentId) : null;
    const account = getAll('accounts').find((a) => a.customerId === id) || null;
    const booklets = getAll('booklets').filter((b) => b.customerId === id);
    return {
      ...customer,
      agentName: agent?.name || 'Unassigned',
      account,
      booklets
    };
  },

  async findByPhone(phone) {
    await delay();
    const normalized = normalizePhone(phone);
    return getAll('customers').find((c) => normalizePhone(c.phone) === normalized) || null;
  },

  /**
   * Onboard a new customer, create their Account, and optionally assign an initial Booklet.
   */
  async create(payload) {
    await delay();
    const name = String(payload?.name || '').trim();
    const phone = normalizePhone(payload?.phone);
    if (!name || !phone) {
      throw serviceError('Customer name and phone number are required.', 'VALIDATION_ERROR', 400);
    }

    const dup = getAll('customers').find((c) => normalizePhone(c.phone) === phone);
    if (dup) {
      throw serviceError(`A customer with phone ${phone} already exists.`, 'DUPLICATE_PHONE', 409);
    }

    if (payload.agentId && !get('agents', payload.agentId)) {
      throw serviceError('Selected agent not found.', 'NOT_FOUND', 404);
    }

    const todayStr = new Date().toISOString().slice(0, 10);
    const created = batch(() => {
      const customerId = nextEntityId('cus');
      const customer = insert('customers', {
        id: customerId,
        name,
        phone,
        pin: String(payload.pin || '1234'),
        address: String(payload.address || '').trim(),
        idType: String(payload.idType || '').trim(),
        idNumber: String(payload.idNumber || '').trim(),
        bvnNin: String(payload.bvnNin || '').trim(),
        photoUrl: String(payload.photoUrl || ''),
        nextOfKin: payload.nextOfKin || { name: '', phone: '', relationship: '' },
        agentId: payload.agentId || null,
        roleId: 'customer',
        status: 'active',
        createdAt: todayStr
      });

      const account = insert('accounts', {
        id: nextEntityId('acc'),
        customerId,
        status: 'active',
        createdAt: todayStr
      });

      let assignedBooklet = null;
      if (payload.initialBooklet?.bookletId) {
        const b = get('booklets', payload.initialBooklet.bookletId);
        if (!b || b.status !== 'unused') {
          throw serviceError('Selected booklet is not available.', 'BOOKLET_UNAVAILABLE', 409);
        }
        const startDate = payload.initialBooklet.startDate || todayStr;
        const termMonths = Number(payload.initialBooklet.termMonths || 3);
        assignedBooklet = update('booklets', b.id, {
          accountId: account.id,
          customerId,
          assignedAgentId: customer.agentId || b.assignedAgentId,
          packageId: payload.initialBooklet.packageId || 'daily_basic',
          termMonths,
          startDate,
          maturityDate: calculateMaturityDate(startDate, termMonths),
          dailyAmount: Number(payload.initialBooklet.dailyAmount || 1000),
          targetGoal: payload.initialBooklet.targetGoal || null,
          members: payload.initialBooklet.members || [],
          balance: 0,
          status: 'active'
        });
      }

      recordAudit({
        action: 'customers.create',
        entity: 'customers',
        entityId: customerId,
        after: { customer, accountId: account.id, bookletId: assignedBooklet?.id || null }
      });

      return { customer, account, booklet: assignedBooklet };
    });

    publish('customers:created', created);
    return created;
  },

  async update(id, patch) {
    await delay();
    const existing = get('customers', id);
    if (!existing) throw serviceError('Customer not found.', 'NOT_FOUND', 404);

    if (patch.phone !== undefined) {
      const normalized = normalizePhone(patch.phone);
      const dup = getAll('customers').find((c) => c.id !== id && normalizePhone(c.phone) === normalized);
      if (dup) throw serviceError(`Phone ${normalized} belongs to another customer.`, 'DUPLICATE_PHONE', 409);
      patch = { ...patch, phone: normalized };
    }

    const updated = update('customers', id, patch);
    recordAudit({
      action: 'customers.update',
      entity: 'customers',
      entityId: id,
      before: existing,
      after: updated
    });
    publish('customers:updated', updated);
    return updated;
  },

  async reassignAgent(customerId, agentId) {
    await delay();
    const existing = get('customers', customerId);
    if (!existing) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    if (!get('agents', agentId)) throw serviceError('Agent not found.', 'NOT_FOUND', 404);

    const updated = batch(() => {
      const c = update('customers', customerId, { agentId });
      for (const b of getAll('booklets')) {
        if (b.customerId === customerId && b.status === 'active') {
          update('booklets', b.id, { assignedAgentId: agentId });
        }
      }
      recordAudit({
        action: 'customers.reassign',
        entity: 'customers',
        entityId: customerId,
        before: { agentId: existing.agentId },
        after: { agentId }
      });
      return c;
    });

    publish('customers:updated', updated);
    return updated;
  },

  async bulkReassignAgent(customerIds = [], agentId) {
    await delay();
    if (!get('agents', agentId)) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const updatedList = batch(() => {
      const res = [];
      for (const cid of customerIds) {
        const existing = get('customers', cid);
        if (!existing) continue;
        res.push(update('customers', cid, { agentId }));
        for (const b of getAll('booklets')) {
          if (b.customerId === cid && b.status === 'active') {
            update('booklets', b.id, { assignedAgentId: agentId });
          }
        }
      }
      recordAudit({
        action: 'customers.bulk_reassign',
        entity: 'customers',
        entityId: customerIds.join(','),
        after: { agentId, count: res.length }
      });
      return res;
    });
    publish('customers:updated', { agentId, count: updatedList.length });
    return updatedList;
  },

  async setStatus(customerId, status) {
    await delay();
    const existing = get('customers', customerId);
    if (!existing) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    const updated = batch(() => {
      const c = update('customers', customerId, { status });
      const account = getAll('accounts').find((a) => a.customerId === customerId);
      if (account) update('accounts', account.id, { status });
      recordAudit({
        action: 'customers.status',
        entity: 'customers',
        entityId: customerId,
        before: { status: existing.status },
        after: { status }
      });
      return c;
    });
    publish('customers:updated', updated);
    return updated;
  },

  async resetPin(customerId, newPin = '1234') {
    await delay();
    const existing = get('customers', customerId);
    if (!existing) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    const updated = update('customers', customerId, { pin: String(newPin) });
    recordAudit({
      action: 'customers.pin_reset',
      entity: 'customers',
      entityId: customerId
    });
    return updated;
  },

  async getSummary(customerId) {
    await delay();
    const customer = get('customers', customerId);
    if (!customer) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    const booklets = getAll('booklets').filter((b) => b.customerId === customerId);
    const collections = getAll('collections').filter((c) => c.customerId === customerId);
    const withdrawals = getAll('withdrawals').filter((w) => w.customerId === customerId);
    const grantEligibility = evaluateGrantEligibility(customer, booklets, collections, settingsMap);
    const totalBalance = booklets.reduce((sum, b) => sum + Number(b.balance || 0), 0);
    return {
      customer,
      totalBalance,
      booklets,
      collectionsCount: collections.length,
      withdrawals,
      grantEligibility
    };
  }
};
