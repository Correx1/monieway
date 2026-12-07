import dayjs from 'dayjs';
import { APP_CONFIG } from '../core/config.js';
import { get, getAll, insert, update } from '../db/db.js';
import { calculateAgentCommission, calculateDailyAgentTotals } from './calculations.js';
import { delay, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

function computeSevenDayAverage(agentId, allCollections, today = dayjs()) {
  const workingDates = [];
  for (let i = 0; i < 14 && workingDates.length < 7; i += 1) {
    const dt = today.subtract(i, 'day');
    if (dt.day() === 0) continue;
    workingDates.push(dt.format('YYYY-MM-DD'));
  }
  if (workingDates.length === 0) return 0;
  const total = workingDates.reduce(
    (sum, dateStr) => sum + calculateDailyAgentTotals(agentId, dateStr, allCollections).totalAmount,
    0
  );
  return Math.round(total / workingDates.length);
}

export const agentsService = {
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

    const today = dayjs().startOf('day');
    const todayStr = today.format('YYYY-MM-DD');
    const allCollections = getAll('collections');
    const allCustomers = getAll('customers');
    const allBooklets = getAll('booklets');
    const todayRecs = new Map(
      getAll('reconciliations')
        .filter((r) => r.date === todayStr)
        .map((r) => [r.agentId, r])
    );

    let rows = getAll('agents').map((agent) => {
      const todayTotals = calculateDailyAgentTotals(agent.id, todayStr, allCollections);
      const customerCount = allCustomers.filter((c) => c.agentId === agent.id).length;
      const bookletStock = allBooklets.filter((b) => b.assignedAgentId === agent.id && b.status === 'unused').length;
      const rec = todayRecs.get(agent.id);
      return {
        ...agent,
        region: agent.region || APP_CONFIG.defaultRegion,
        devicePolicy: agent.devicePolicy || APP_CONFIG.defaultDevicePolicy,
        todayCollected: todayTotals.totalAmount,
        todayVisits: todayTotals.count,
        sevenDayAvg: computeSevenDayAverage(agent.id, allCollections, today),
        customerCount,
        bookletStock,
        depositStatus: rec?.status || 'pending'
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((a) =>
        a.name.toLowerCase().includes(q) ||
        a.phone.toLowerCase().includes(q) ||
        String(a.zone || '').toLowerCase().includes(q) ||
        String(a.region || '').toLowerCase().includes(q)
      );
    }

    if (filters.status) {
      rows = rows.filter((a) => a.status === filters.status);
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

  async getById(agentId) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const today = dayjs().startOf('day');
    const todayStr = today.format('YYYY-MM-DD');
    const allCollections = getAll('collections');
    const customers = getAll('customers').filter((c) => c.agentId === agentId);
    const bookletStock = getAll('booklets').filter((b) => b.assignedAgentId === agentId && b.status === 'unused').length;
    const todayTotals = calculateDailyAgentTotals(agentId, todayStr, allCollections);
    const todayRec = getAll('reconciliations').find((r) => r.agentId === agentId && r.date === todayStr);

    return {
      ...agent,
      region: agent.region || APP_CONFIG.defaultRegion,
      devicePolicy: agent.devicePolicy || APP_CONFIG.defaultDevicePolicy,
      customerCount: customers.length,
      bookletStock,
      todayCollected: todayTotals.totalAmount,
      todayVisits: todayTotals.count,
      sevenDayAvg: computeSevenDayAverage(agentId, allCollections, today),
      depositStatus: todayRec?.status || 'pending'
    };
  },

  async create(payload) {
    await delay();
    if (!payload?.name || !payload?.phone) {
      throw serviceError('Agent name and phone are required.', 'VALIDATION_ERROR', 400);
    }
    const phone = String(payload.phone).replace(/[\s-]/g, '').trim();
    if (getAll('agents').some((a) => a.phone === phone)) {
      throw serviceError('An agent with this phone number already exists.', 'DUPLICATE_PHONE', 409);
    }
    const rules = getSettingsMap().collectionRules || {};
    const targetVal = Number(payload.dailyTarget ?? rules.defaultAgentDailyTarget ?? 0);
    if (!targetVal || targetVal <= 0) {
      throw serviceError('Configure a default agent daily target in Settings or enter one explicitly.', 'VALIDATION_ERROR', 400);
    }
    if (rules.agentTargetMin && targetVal < Number(rules.agentTargetMin)) {
      throw serviceError(`Agent daily target cannot be below ${rules.agentTargetMin}.`, 'VALIDATION_ERROR', 400);
    }
    if (rules.agentTargetMax && targetVal > Number(rules.agentTargetMax)) {
      throw serviceError(`Agent daily target cannot exceed ${rules.agentTargetMax}.`, 'VALIDATION_ERROR', 400);
    }

    const created = insert('agents', {
      id: nextEntityId('agt'),
      name: String(payload.name).trim(),
      phone,
      pin: String(payload.pin || '1234'),
      zone: String(payload.zone || '').trim(),
      region: String(payload.region || APP_CONFIG.defaultRegion).trim(),
      devicePolicy: String(payload.devicePolicy || APP_CONFIG.defaultDevicePolicy).trim(),
      dailyTarget: targetVal,
      roleId: 'agent',
      status: payload.status || 'active',
      commissionOverride: payload.commissionOverride || null,
      createdAt: new Date().toISOString().slice(0, 10)
    });
    recordAudit({ action: 'agents.create', entity: 'agents', entityId: created.id, after: created });
    publish('agents:updated', created);
    return created;
  },

  async update(agentId, patch) {
    await delay();
    const existing = get('agents', agentId);
    if (!existing) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    if (patch.phone !== undefined) {
      const normalized = String(patch.phone).replace(/[\s-]/g, '').trim();
      if (getAll('agents').some((a) => a.id !== agentId && a.phone === normalized)) {
        throw serviceError('Phone belongs to another agent.', 'DUPLICATE_PHONE', 409);
      }
      patch = { ...patch, phone: normalized };
    }
    if (patch.dailyTarget !== undefined) {
      const rules = getSettingsMap().collectionRules || {};
      const val = Number(patch.dailyTarget);
      if (rules.agentTargetMin && val < Number(rules.agentTargetMin)) {
        throw serviceError(`Agent daily target cannot be below ${rules.agentTargetMin}.`, 'VALIDATION_ERROR', 400);
      }
      if (rules.agentTargetMax && val > Number(rules.agentTargetMax)) {
        throw serviceError(`Agent daily target cannot exceed ${rules.agentTargetMax}.`, 'VALIDATION_ERROR', 400);
      }
    }
    const updated = update('agents', agentId, patch);
    recordAudit({ action: 'agents.update', entity: 'agents', entityId: agentId, before: existing, after: updated });
    publish('agents:updated', updated);
    return updated;
  },

  async resetPin(agentId, newPin = '1234') {
    await delay();
    const existing = get('agents', agentId);
    if (!existing) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const updated = update('agents', agentId, { pin: String(newPin) });
    recordAudit({ action: 'agents.pin_reset', entity: 'agents', entityId: agentId });
    return updated;
  },

  async getPerformance(agentId, dateStr = new Date().toISOString().slice(0, 10)) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const totals = calculateDailyAgentTotals(agentId, dateStr, getAll('collections'));
    const progressPercent = agent.dailyTarget > 0
      ? Math.round((totals.totalAmount / agent.dailyTarget) * 100)
      : 0;
    return { agentId, date: dateStr, dailyTarget: agent.dailyTarget, progressPercent, ...totals };
  },

  async getDailyCollections(agentId, { fromDate = '', toDate = '' } = {}) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const cols = getAll('collections').filter((c) => {
      if (c.agentId !== agentId || c.status === 'reversed') return false;
      if (fromDate && c.date < fromDate) return false;
      if (toDate && c.date > toDate) return false;
      return true;
    });

    const byDate = new Map();
    for (const c of cols) {
      const row = byDate.get(c.date) || { date: c.date, totalAmount: 0, visits: 0 };
      row.totalAmount += Number(c.amount || 0);
      row.visits += 1;
      byDate.set(c.date, row);
    }

    return Array.from(byDate.values())
      .map((row) => ({
        ...row,
        dailyTarget: agent.dailyTarget,
        progressPercent: agent.dailyTarget > 0 ? Math.round((row.totalAmount / agent.dailyTarget) * 100) : 0
      }))
      .sort((a, b) => b.date.localeCompare(a.date));
  },

  async getMonthSummary(agentId, monthStr = dayjs().format('YYYY-MM')) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const cols = getAll('collections').filter(
      (c) => c.agentId === agentId && c.status !== 'reversed' && String(c.date).startsWith(monthStr)
    );
    const totalCollected = cols.reduce((s, c) => s + Number(c.amount || 0), 0);
    const activeDays = new Set(cols.map((c) => c.date)).size;
    return {
      month: monthStr,
      totalCollected,
      visits: cols.length,
      activeDays
    };
  },

  async getEarnings(agentId, { fromDate = '', toDate = '' } = {}) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    const cols = getAll('collections').filter((c) => {
      if (c.agentId !== agentId) return false;
      if (fromDate && c.date < fromDate) return false;
      if (toDate && c.date > toDate) return false;
      return true;
    });
    const newCustomers = getAll('customers').filter((c) => {
      if (c.agentId !== agentId) return false;
      if (fromDate && c.createdAt < fromDate) return false;
      if (toDate && c.createdAt > toDate) return false;
      return true;
    }).length;
    const calc = calculateAgentCommission(agent, cols, newCustomers, settingsMap);
    const hasOverride = Boolean(agent.commissionOverride || settingsMap.commission?.agentOverrides?.[agent.id]);
    return {
      ...calc,
      isOverride: hasOverride
    };
  }
};
