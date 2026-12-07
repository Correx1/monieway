import dayjs from 'dayjs';
import { get, getAll, insert, list, update } from '../db/db.js';
import { delay, getActor, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function enrichIssue(issue, maps) {
  const cus = issue.relatedCustomerId ? maps.customers.get(issue.relatedCustomerId) : null;
  const bkl = issue.relatedBookletId ? maps.booklets.get(issue.relatedBookletId) : null;
  const agt = issue.relatedAgentId ? maps.agents.get(issue.relatedAgentId) : null;
  const assigneeId = issue.assigneeId || issue.assignedTo || null;
  const assignee = assigneeId ? maps.users.get(assigneeId) : null;

  return {
    ...issue,
    type: issue.type || issue.category || 'other',
    assigneeId,
    assigneeName: assignee?.name || 'Unassigned',
    relatedCustomerName: cus?.name || null,
    relatedBookletId: bkl?.id || issue.relatedBookletId || null,
    relatedAgentName: agt?.name || null,
    notes: Array.isArray(issue.notes) ? issue.notes : []
  };
}

function buildLookupMaps() {
  return {
    customers: new Map(getAll('customers').map((c) => [c.id, c])),
    booklets: new Map(getAll('booklets').map((b) => [b.id, b])),
    agents: new Map(getAll('agents').map((a) => [a.id, a])),
    users: new Map(getAll('users').map((u) => [u.id, u]))
  };
}

export const notificationsService = {
  async list(query = {}) {
    await delay();
    const filters = query.filters || {};
    return list('notifications', {
      sortBy: 'createdAt',
      sortDir: 'desc',
      ...query,
      predicate: (row) => {
        const targetKind = filters.kind || 'notification';
        if (row.kind !== targetKind) return false;
        if (filters.category && row.category !== filters.category) return false;
        if (filters.read === 'read' || filters.read === true) {
          if (!row.read) return false;
        } else if (filters.read === 'unread' || filters.read === false) {
          if (row.read) return false;
        }
        if (filters.fromDate || filters.toDate) {
          const rowDate = String(row.createdAt || '').slice(0, 10);
          if (filters.fromDate && rowDate < filters.fromDate) return false;
          if (filters.toDate && rowDate > filters.toDate) return false;
        }
        return true;
      }
    });
  },

  async getUnreadCount() {
    await delay(0);
    return getAll('notifications').filter((n) => n.kind === 'notification' && !n.read).length;
  },

  async getOperationalSummary() {
    await delay();
    const todayStr = dayjs().format('YYYY-MM-DD');
    const reconciliations = getAll('reconciliations');
    const shortfalls = reconciliations.filter((r) => r.status === 'shortfall').length;
    const pendingAdjustments = getAll('collectionAdjustments').filter((a) => a.status === 'pending').length;
    const pendingWithdrawals = getAll('withdrawals').filter((w) => w.status === 'pending').length;
    const pendingGrants = getAll('grantApplications').filter((g) => g.status === 'pending').length;

    const agents = getAll('agents').filter((a) => a.status === 'active');
    const booklets = getAll('booklets');
    const lowStockAgents = agents.filter((agent) => {
      const unusedCount = booklets.filter((b) => b.assignedAgentId === agent.id && b.status === 'unused').length;
      return unusedCount <= 10;
    }).length;
    const maturedBooklets = booklets.filter(
      (b) => b.status === 'matured' || (b.status === 'active' && b.maturityDate && b.maturityDate <= todayStr)
    ).length;

    return {
      shortfalls,
      pendingAdjustments,
      pendingWithdrawals,
      pendingGrants,
      lowStockAgents,
      maturedBooklets
    };
  },

  async markRead(id) {
    await delay(0);
    const existing = get('notifications', id);
    if (!existing) throw serviceError('Notification not found.', 'NOT_FOUND', 404);
    const updated = update('notifications', id, { read: true });
    publish('notifications:updated', updated);
    return updated;
  },

  async markUnread(id) {
    await delay(0);
    const existing = get('notifications', id);
    if (!existing) throw serviceError('Notification not found.', 'NOT_FOUND', 404);
    const updated = update('notifications', id, { read: false });
    publish('notifications:updated', updated);
    return updated;
  },

  async markAllRead() {
    await delay();
    for (const row of getAll('notifications')) {
      if (row.kind === 'notification' && !row.read) {
        update('notifications', row.id, { read: true });
      }
    }
    publish('notifications:updated', { allRead: true });
    return true;
  },

  async create(payload) {
    await delay();
    const created = insert('notifications', {
      id: nextEntityId(payload.kind === 'issue' ? 'iss' : 'ntf'),
      kind: payload.kind || 'notification',
      category: payload.category || 'general',
      title: String(payload.title || '').trim(),
      message: String(payload.message || '').trim(),
      link: payload.link || '',
      read: false,
      createdAt: new Date().toISOString()
    });
    publish('notifications:updated', created);
    return created;
  },

  async listIssues(query = {}) {
    await delay();
    const filters = query.filters || {};
    const search = String(query.search || '').trim().toLowerCase();
    const maps = buildLookupMaps();

    let rows = getAll('notifications')
      .filter((row) => row.kind === 'issue')
      .map((row) => enrichIssue(row, maps));

    if (filters.status) {
      rows = rows.filter((r) => r.status === filters.status);
    }
    if (filters.type) {
      rows = rows.filter((r) => r.type === filters.type);
    }
    if (filters.assigneeId) {
      rows = rows.filter((r) => r.assigneeId === filters.assigneeId);
    }
    if (filters.priority) {
      rows = rows.filter((r) => r.priority === filters.priority);
    }
    if (search) {
      rows = rows.filter((r) =>
        [
          r.id,
          r.title,
          r.message,
          r.type,
          r.status,
          r.assigneeName,
          r.relatedCustomerName,
          r.relatedBookletId,
          r.relatedAgentName
        ]
          .filter(Boolean)
          .some((val) => String(val).toLowerCase().includes(search))
      );
    }

    const sortBy = query.sortBy || 'createdAt';
    const sortDir = query.sortDir === 'asc' ? 1 : -1;
    rows.sort((a, b) => {
      const av = String(a[sortBy] ?? '');
      const bv = String(b[sortBy] ?? '');
      return av.localeCompare(bv) * sortDir;
    });

    const total = rows.length;
    const pageSize = query.pageSize === Infinity ? total || 1 : Number(query.pageSize || 10);
    const page = Math.max(1, Number(query.page || 1));
    const start = (page - 1) * pageSize;

    return {
      items: query.pageSize === Infinity ? rows : rows.slice(start, start + pageSize),
      total,
      page,
      pageSize
    };
  },

  async getIssueById(issueId) {
    await delay();
    const existing = get('notifications', issueId);
    if (!existing || existing.kind !== 'issue') {
      throw serviceError('Issue not found.', 'NOT_FOUND', 404);
    }
    return enrichIssue(existing, buildLookupMaps());
  },

  async createIssue(payload) {
    await delay();
    const title = String(payload.title || '').trim();
    const message = String(payload.message || '').trim();
    if (!title) {
      throw serviceError('Issue title is required.', 'VALIDATION_ERROR', 400);
    }
    const actor = getActor();
    const nowIso = new Date().toISOString();
    const notes = message
      ? [{ id: nextEntityId('nte'), actorId: actor.actorId, actorName: actor.actorName, text: message, createdAt: nowIso }]
      : [];

    const created = insert('notifications', {
      id: nextEntityId('iss'),
      kind: 'issue',
      type: payload.type || 'other',
      category: payload.type || payload.category || 'other',
      title,
      message,
      relatedCustomerId: payload.relatedCustomerId || null,
      relatedBookletId: payload.relatedBookletId || null,
      relatedAgentId: payload.relatedAgentId || null,
      assigneeId: payload.assigneeId || null,
      assignedTo: payload.assigneeId || null,
      status: payload.status || 'open',
      priority: payload.priority || 'medium',
      read: false,
      notes,
      createdAt: nowIso
    });

    recordAudit({
      action: 'issues.create',
      entity: 'notifications',
      entityId: created.id,
      after: created
    });
    publish('notifications:updated', created);
    return enrichIssue(created, buildLookupMaps());
  },

  async updateIssue(issueId, patch) {
    await delay();
    const existing = get('notifications', issueId);
    if (!existing || existing.kind !== 'issue') {
      throw serviceError('Issue not found.', 'NOT_FOUND', 404);
    }
    const cleanPatch = { ...patch };
    if (cleanPatch.assigneeId !== undefined) {
      cleanPatch.assignedTo = cleanPatch.assigneeId;
    }
    if (cleanPatch.type !== undefined) {
      cleanPatch.category = cleanPatch.type;
    }
    const updated = update('notifications', issueId, cleanPatch);
    recordAudit({
      action: 'issues.manage',
      entity: 'notifications',
      entityId: issueId,
      before: existing,
      after: updated
    });
    publish('notifications:updated', updated);
    return enrichIssue(updated, buildLookupMaps());
  },

  async addIssueNote(issueId, text) {
    await delay();
    const cleanText = String(text || '').trim();
    if (!cleanText) {
      throw serviceError('Note text is required.', 'VALIDATION_ERROR', 400);
    }
    const existing = get('notifications', issueId);
    if (!existing || existing.kind !== 'issue') {
      throw serviceError('Issue not found.', 'NOT_FOUND', 404);
    }
    const actor = getActor();
    const note = {
      id: nextEntityId('nte'),
      actorId: actor.actorId,
      actorName: actor.actorName,
      text: cleanText,
      createdAt: new Date().toISOString()
    };
    const nextNotes = [...(Array.isArray(existing.notes) ? existing.notes : []), note];
    const updated = update('notifications', issueId, { notes: nextNotes });
    recordAudit({
      action: 'issues.note',
      entity: 'notifications',
      entityId: issueId,
      before: { noteCount: (existing.notes || []).length },
      after: { noteCount: nextNotes.length, latestNote: note }
    });
    publish('notifications:updated', updated);
    return enrichIssue(updated, buildLookupMaps());
  }
};
