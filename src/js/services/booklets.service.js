import dayjs from 'dayjs';
import { batch, get, getAll, insert, update } from '../db/db.js';
import {
  calculateBookletInterest,
  calculateContinuity,
  calculateMaturityDate,
  calculateRunningBalance
} from './calculations.js';
import { delay, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

const DAY_INDEX_TO_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export const bookletsService = {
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

    const customers = new Map(getAll('customers').map((c) => [c.id, c]));
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const settingsMap = getSettingsMap();
    const pkgMap = new Map((settingsMap.packages || []).map((p) => [p.id, p]));

    let rows = getAll('booklets').map((b) => ({
      ...b,
      customerName: b.customerId ? (customers.get(b.customerId)?.name || 'Unknown') : 'Unused stock',
      agentName: b.assignedAgentId ? (agents.get(b.assignedAgentId)?.name || 'Unassigned') : 'Head Office',
      packageName: b.packageId ? (pkgMap.get(b.packageId)?.name || b.packageId) : '—'
    }));

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((b) =>
        String(b.id).toLowerCase().includes(q) ||
        String(b.customerName).toLowerCase().includes(q) ||
        String(b.agentName).toLowerCase().includes(q) ||
        String(b.packageName).toLowerCase().includes(q)
      );
    }

    if (filters.status) rows = rows.filter((b) => b.status === filters.status);
    if (filters.packageId) rows = rows.filter((b) => b.packageId === filters.packageId);
    if (filters.termMonths) rows = rows.filter((b) => String(b.termMonths) === String(filters.termMonths));
    if (filters.assignedAgentId) rows = rows.filter((b) => b.assignedAgentId === filters.assignedAgentId);
    if (filters.batchId) rows = rows.filter((b) => b.batchId === filters.batchId);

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

  async getById(bookletId) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    const customer = booklet.customerId ? get('customers', booklet.customerId) : null;
    const agent = booklet.assignedAgentId ? get('agents', booklet.assignedAgentId) : null;
    const settingsMap = getSettingsMap();
    const pkg = (settingsMap.packages || []).find((p) => p.id === booklet.packageId) || null;
    const collections = getAll('collections').filter((c) => c.bookletId === bookletId);
    const interestPreview = booklet.status !== 'unused'
      ? calculateBookletInterest(booklet, collections, settingsMap)
      : null;
    const continuity = booklet.status !== 'unused'
      ? calculateContinuity(booklet, collections, settingsMap)
      : null;

    return {
      ...booklet,
      customer,
      agent,
      packageName: pkg?.name || booklet.packageId || '—',
      packageConfig: pkg,
      interestPreview,
      continuity
    };
  },

  async resolveQrCode(code) {
    await delay();
    const normalized = String(code || '').trim().toUpperCase();
    const booklet = get('booklets', normalized);
    if (!booklet) {
      throw serviceError('Booklet QR code was not recognised.', 'NOT_FOUND', 404);
    }
    const customer = booklet.customerId ? get('customers', booklet.customerId) : null;
    return {
      booklet,
      customer,
      isAssigned: booklet.status !== 'unused' && Boolean(customer)
    };
  },

  async listBatches(query = {}) {
    await delay();
    const { search = '', sortBy = 'createdAt', sortDir = 'desc', page = 1, pageSize = 20 } = query;
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const booklets = getAll('booklets');

    let rows = getAll('bookletBatches').map((batchRow) => {
      const inBatch = booklets.filter((b) => b.batchId === batchRow.id);
      const unusedCount = inBatch.filter((b) => b.status === 'unused').length;
      const firstId = inBatch[0]?.id || '';
      const lastId = inBatch[inBatch.length - 1]?.id || '';
      return {
        ...batchRow,
        rangeLabel: firstId && lastId ? `${firstId} – ${lastId}` : `${batchRow.prefix}-${batchRow.startNumber}..${batchRow.endNumber}`,
        assignedAgentName: batchRow.assignedAgentId ? (agents.get(batchRow.assignedAgentId)?.name || 'Unassigned') : 'Head Office',
        unusedCount,
        assignedCount: inBatch.length - unusedCount
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((b) =>
        b.id.toLowerCase().includes(q) ||
        b.rangeLabel.toLowerCase().includes(q) ||
        b.assignedAgentName.toLowerCase().includes(q)
      );
    }

    if (sortBy) {
      rows.sort((a, b) => {
        const av = a[sortBy];
        const bv = b[sortBy];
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

  async getBatchBooklets(batchId) {
    await delay();
    const batchRow = get('bookletBatches', batchId);
    if (!batchRow) throw serviceError('Booklet batch not found.', 'NOT_FOUND', 404);
    const booklets = getAll('booklets')
      .filter((b) => b.batchId === batchId)
      .sort((a, b) => a.id.localeCompare(b.id));
    return { batch: batchRow, booklets };
  },

  async getStockSummary() {
    await delay();
    const agents = getAll('agents');
    const unused = getAll('booklets').filter((b) => b.status === 'unused');
    const headOfficeUnused = unused.filter((b) => !b.assignedAgentId).length;
    const byAgent = agents.map((agent) => ({
      agentId: agent.id,
      agentName: agent.name,
      zone: agent.zone,
      unusedCount: unused.filter((b) => b.assignedAgentId === agent.id).length
    }));
    return {
      totalUnused: unused.length,
      headOfficeUnused,
      agentHeldUnused: unused.length - headOfficeUnused,
      byAgent
    };
  },

  async generateBatch({ count = 50, assignedAgentId = null }) {
    await delay();
    const safeCount = Number(count);
    if (!Number.isInteger(safeCount) || safeCount < 1 || safeCount > 500) {
      throw serviceError('Batch count must be between 1 and 500.', 'VALIDATION_ERROR', 400);
    }
    if (assignedAgentId && !get('agents', assignedAgentId)) {
      throw serviceError('Assigned agent not found.', 'NOT_FOUND', 404);
    }

    const numbering = get('settings', 'bookletNumbering')?.value || {
      prefix: 'MW',
      year: String(new Date().getFullYear()),
      padLength: 4,
      separator: '-',
      nextSequence: 1
    };

    const startNumber = Number(numbering.nextSequence || 1);
    const endNumber = startNumber + safeCount - 1;
    const prefixFull = `${numbering.prefix}${numbering.separator}${numbering.year}`;

    const result = batch(() => {
      const batchRecord = insert('bookletBatches', {
        id: nextEntityId('bat'),
        prefix: prefixFull,
        startNumber,
        endNumber,
        count: safeCount,
        assignedAgentId: assignedAgentId || null,
        createdAt: new Date().toISOString().slice(0, 10)
      });

      const createdBooklets = [];
      for (let seq = startNumber; seq <= endNumber; seq += 1) {
        const id = `${prefixFull}${numbering.separator}${String(seq).padStart(Number(numbering.padLength || 4), '0')}`;
        createdBooklets.push(insert('booklets', {
          id,
          batchId: batchRecord.id,
          accountId: null,
          customerId: null,
          assignedAgentId: assignedAgentId || null,
          packageId: null,
          termMonths: null,
          startDate: null,
          maturityDate: null,
          dailyAmount: null,
          targetGoal: null,
          members: [],
          balance: 0,
          status: 'unused'
        }));
      }

      update('settings', 'bookletNumbering', {
        value: { ...numbering, nextSequence: endNumber + 1 }
      });

      recordAudit({
        action: 'booklets.create_batch',
        entity: 'bookletBatches',
        entityId: batchRecord.id,
        after: batchRecord
      });

      return { batch: batchRecord, booklets: createdBooklets };
    });

    publish('booklets:batch_created', result.batch);
    return result;
  },

  async assignBatch(batchId, agentId) {
    await delay();
    const existing = get('bookletBatches', batchId);
    if (!existing) throw serviceError('Batch not found.', 'NOT_FOUND', 404);
    if (!get('agents', agentId)) throw serviceError('Agent not found.', 'NOT_FOUND', 404);

    const updated = batch(() => {
      const b = update('bookletBatches', batchId, { assignedAgentId: agentId });
      for (const booklet of getAll('booklets')) {
        if (booklet.batchId === batchId && booklet.status === 'unused') {
          update('booklets', booklet.id, { assignedAgentId: agentId });
        }
      }
      recordAudit({
        action: 'booklets.assign_batch',
        entity: 'bookletBatches',
        entityId: batchId,
        before: { assignedAgentId: existing.assignedAgentId },
        after: { assignedAgentId: agentId }
      });
      return b;
    });

    publish('booklets:updated', updated);
    return updated;
  },

  async getNextUnusedForAgent(agentId = null) {
    await delay();
    const all = getAll('booklets').filter((b) => b.status === 'unused');
    const agentMatch = agentId ? all.find((b) => b.assignedAgentId === agentId) : null;
    return agentMatch || all[0] || null;
  },

  async assignBookletToAccount({ bookletId, accountId, packageId, termMonths, startDate, dailyAmount, targetGoal = null, members = [] }) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    if (booklet.status !== 'unused') throw serviceError('Booklet is already assigned.', 'BOOKLET_UNAVAILABLE', 409);

    const account = get('accounts', accountId);
    if (!account) throw serviceError('Account not found.', 'NOT_FOUND', 404);

    const customer = get('customers', account.customerId);
    const settingsMap = getSettingsMap();
    const pkg = (settingsMap.packages || []).find((p) => p.id === packageId);
    if (!pkg || pkg.active === false) {
      throw serviceError('Selected savings package is unavailable.', 'VALIDATION_ERROR', 400);
    }
    if (Array.isArray(pkg.allowedTerms) && pkg.allowedTerms.length > 0 && !pkg.allowedTerms.map(Number).includes(Number(termMonths))) {
      throw serviceError(`Term of ${termMonths} months is not permitted for ${pkg.name}.`, 'VALIDATION_ERROR', 400);
    }
    if (pkg.maxMembers && Array.isArray(members) && members.length > Number(pkg.maxMembers)) {
      throw serviceError(`Maximum ${pkg.maxMembers} group members allowed for ${pkg.name}.`, 'VALIDATION_ERROR', 400);
    }

    const start = startDate || new Date().toISOString().slice(0, 10);
    const maturityDate = calculateMaturityDate(start, termMonths);

    const updated = update('booklets', bookletId, {
      accountId: account.id,
      customerId: account.customerId,
      assignedAgentId: customer?.agentId || booklet.assignedAgentId,
      packageId,
      termMonths: Number(termMonths),
      startDate: start,
      maturityDate,
      dailyAmount: Number(dailyAmount || 0),
      targetGoal,
      members,
      balance: 0,
      status: 'active'
    });

    recordAudit({
      action: 'booklets.assign',
      entity: 'booklets',
      entityId: bookletId,
      after: updated
    });
    publish('booklets:updated', updated);
    return updated;
  },

  async setStatus(bookletId, status) {
    await delay();
    const allowed = new Set(['active', 'matured', 'withdrawn', 'closed']);
    if (!allowed.has(status)) {
      throw serviceError(`Invalid booklet status "${status}".`, 'VALIDATION_ERROR', 400);
    }
    const existing = get('booklets', bookletId);
    if (!existing) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    const updated = update('booklets', bookletId, { status });
    recordAudit({
      action: 'booklets.status',
      entity: 'booklets',
      entityId: bookletId,
      before: { status: existing.status },
      after: { status }
    });
    publish('booklets:updated', updated);
    return updated;
  },

  async getLedger(bookletId) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const entries = getAll('collections')
      .filter((c) => c.bookletId === bookletId)
      .sort((a, b) => (a.date === b.date ? a.timestamp.localeCompare(b.timestamp) : a.date.localeCompare(b.date)));

    let running = 0;
    const ledger = entries.map((entry) => {
      if (entry.status !== 'reversed') {
        running += Number(entry.amount || 0);
      }
      return {
        ...entry,
        agentName: agents.get(entry.agentId)?.name || entry.agentId,
        runningBalance: running
      };
    });

    return {
      booklet,
      runningBalance: calculateRunningBalance(bookletId, entries),
      entries: ledger
    };
  },

  /**
   * Build a day-by-day calendar ledger for a given month (YYYY-MM) mirroring the physical booklet.
   */
  async getCalendarLedger(bookletId, monthStr = dayjs().format('YYYY-MM')) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);

    const settingsMap = getSettingsMap();
    const workingDays = settingsMap.company?.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const entries = getAll('collections').filter((c) => c.bookletId === bookletId);

    const byDate = new Map();
    for (const entry of entries) {
      if (!byDate.has(entry.date)) byDate.set(entry.date, []);
      byDate.get(entry.date).push(entry);
    }

    const monthStart = dayjs(`${monthStr}-01`).startOf('month');
    const daysInMonth = monthStart.daysInMonth();
    const todayStr = dayjs().format('YYYY-MM-DD');

    const days = [];
    for (let d = 1; d <= daysInMonth; d += 1) {
      const cursor = monthStart.date(d);
      const dateStr = cursor.format('YYYY-MM-DD');
      const dayName = DAY_INDEX_TO_NAME[cursor.day()];
      const isWorkingDay = workingDays.includes(dayName);
      const dayEntries = byDate.get(dateStr) || [];
      const activeEntries = dayEntries.filter((e) => e.status !== 'reversed');
      const amount = activeEntries.reduce((s, e) => s + Number(e.amount || 0), 0);

      let state = 'unstarted';
      if (dayEntries.length > 0 && activeEntries.length === 0) {
        state = 'reversed';
      } else if (activeEntries.length > 0) {
        state = 'paid';
      } else if (!booklet.startDate || dateStr < booklet.startDate) {
        state = 'before-start';
      } else if (dateStr > todayStr) {
        state = 'future';
      } else if (!isWorkingDay) {
        state = 'non-working';
      } else {
        state = 'missed';
      }

      days.push({
        date: dateStr,
        dayOfMonth: d,
        dayName,
        weekdayIndex: cursor.day(),
        state,
        amount,
        agentName: activeEntries[0] ? (agents.get(activeEntries[0].agentId)?.name || activeEntries[0].agentId) : '',
        entriesCount: activeEntries.length
      });
    }

    return {
      month: monthStart.format('YYYY-MM'),
      monthLabel: monthStart.format('MMMM YYYY'),
      firstWeekday: monthStart.day(),
      days
    };
  },

  async getInterestPreview(bookletId, asOfDate = new Date()) {
    await delay();
    const booklet = get('booklets', bookletId);
    if (!booklet) throw serviceError('Booklet not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    const collections = getAll('collections').filter((c) => c.bookletId === bookletId);
    return calculateBookletInterest(booklet, collections, settingsMap, asOfDate);
  }
};
