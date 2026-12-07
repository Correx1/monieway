import { get, getAll, list } from '../db/db.js';
import { delay, recordAudit, serviceError } from './service-utils.js';

export const auditService = {
  async list(query = {}) {
    await delay();
    const filters = query.filters || {};
    const search = String(query.search || '').trim().toLowerCase();

    return list('auditLog', {
      sortBy: 'timestamp',
      sortDir: 'desc',
      ...query,
      search: '',
      predicate: (entry) => {
        if (filters.actorId && entry.actorId !== filters.actorId) return false;
        if (filters.action && entry.action !== filters.action) return false;
        if (filters.entity && entry.entity !== filters.entity) return false;
        const entryDate = String(entry.timestamp || '').slice(0, 10);
        if (filters.fromDate && entryDate < filters.fromDate) return false;
        if (filters.toDate && entryDate > filters.toDate) return false;
        if (search) {
          const hay = [
            entry.id,
            entry.actorName,
            entry.action,
            entry.entity,
            entry.entityId
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      }
    });
  },

  async getFilterOptions() {
    await delay(0);
    const entries = getAll('auditLog');
    const actorMap = new Map();
    const actions = new Set();
    const entities = new Set();

    for (const e of entries) {
      if (e.actorId && e.actorName) {
        actorMap.set(e.actorId, e.actorName);
      }
      if (e.action) actions.add(e.action);
      if (e.entity) entities.add(e.entity);
    }

    return {
      actors: Array.from(actorMap.entries()).map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name)),
      actions: Array.from(actions).sort(),
      entities: Array.from(entities).sort()
    };
  },

  async listByCustomer(customerId, query = {}) {
    await delay();
    const accountIds = new Set(
      getAll('accounts').filter((a) => a.customerId === customerId).map((a) => a.id)
    );
    const bookletIds = new Set(
      getAll('booklets').filter((b) => b.customerId === customerId).map((b) => b.id)
    );
    const collectionIds = new Set(
      getAll('collections').filter((c) => c.customerId === customerId).map((c) => c.id)
    );
    const withdrawalIds = new Set(
      getAll('withdrawals').filter((w) => w.customerId === customerId).map((w) => w.id)
    );
    const grantAppIds = new Set(
      getAll('grantApplications').filter((g) => g.customerId === customerId).map((g) => g.id)
    );

    return list('auditLog', {
      sortBy: 'timestamp',
      sortDir: 'desc',
      ...query,
      predicate: (entry) => {
        if (entry.entity === 'customers' && entry.entityId === customerId) return true;
        if (entry.entity === 'accounts' && accountIds.has(entry.entityId)) return true;
        if (entry.entity === 'booklets' && bookletIds.has(entry.entityId)) return true;
        if (entry.entity === 'collections' && collectionIds.has(entry.entityId)) return true;
        if (entry.entity === 'withdrawals' && withdrawalIds.has(entry.entityId)) return true;
        if (entry.entity === 'grantApplications' && grantAppIds.has(entry.entityId)) return true;
        if (entry.after?.bookletId && bookletIds.has(entry.after.bookletId)) return true;
        return false;
      }
    });
  },

  async listByAgent(agentId, query = {}) {
    await delay();
    const customerIds = new Set(
      getAll('customers').filter((c) => c.agentId === agentId).map((c) => c.id)
    );
    return list('auditLog', {
      sortBy: 'timestamp',
      sortDir: 'desc',
      ...query,
      predicate: (entry) => {
        if (entry.actorId === agentId) return true;
        if (entry.entity === 'agents' && entry.entityId === agentId) return true;
        if (entry.after?.agentId === agentId || entry.after?.assignedAgentId === agentId) return true;
        if (entry.entity === 'customers' && customerIds.has(entry.entityId)) return true;
        return false;
      }
    });
  },

  async getById(id) {
    await delay();
    const row = get('auditLog', id);
    if (!row) throw serviceError('Audit record not found.', 'NOT_FOUND', 404);
    return row;
  },

  async log(entry) {
    await delay(0);
    return recordAudit(entry);
  }
};
