import { get, getAll, resetDemoData as dbResetDemoData, update } from '../db/db.js';
import {
  calculateAgentCommission,
  calculateBookletInterest,
  getEffectiveInterestRate as calcRate,
  settingsListToMap
} from './calculations.js';
import { delay, getActor, publish, recordAudit, serviceError } from './service-utils.js';

function resolveGroupMeta(row) {
  if (!row) return { updatedBy: '', updatedAt: '' };
  let updatedBy = row.updatedBy || '';
  let updatedAt = row.updatedAt || '';
  if (!updatedBy || !updatedAt) {
    const audits = getAll('auditLog')
      .filter((a) => a.entity === 'settings' && a.entityId === row.key)
      .sort((a, b) => String(b.timestamp || '').localeCompare(String(a.timestamp || '')));
    if (audits[0]) {
      updatedBy = updatedBy || audits[0].actorName || '';
      updatedAt = updatedAt || audits[0].timestamp || '';
    }
  }
  return { updatedBy, updatedAt };
}

export const settingsService = {
  /**
   * Return all settings groups as a key -> value map.
   * @returns {Promise<Record<string, any>>}
   */
  async getAll() {
    await delay();
    return settingsListToMap(getAll('settings'));
  },

  /**
   * Return all settings groups with { value, updatedBy, updatedAt } metadata.
   */
  async getAllWithMeta() {
    await delay();
    const out = {};
    for (const row of getAll('settings')) {
      const meta = resolveGroupMeta(row);
      out[row.key] = {
        key: row.key,
        value: row.value,
        updatedBy: meta.updatedBy,
        updatedAt: meta.updatedAt
      };
    }
    return out;
  },

  /**
   * Return a single settings group by key.
   * @param {string} key
   */
  async getGroup(key) {
    await delay();
    const row = get('settings', key);
    if (!row) throw serviceError(`Settings group "${key}" not found.`, 'NOT_FOUND', 404);
    return row.value;
  },

  /**
   * Return a single settings group with last-changed actor/timestamp metadata.
   * @param {string} key
   */
  async getGroupWithMeta(key) {
    await delay();
    const row = get('settings', key);
    if (!row) throw serviceError(`Settings group "${key}" not found.`, 'NOT_FOUND', 404);
    const meta = resolveGroupMeta(row);
    return {
      key: row.key,
      value: row.value,
      updatedBy: meta.updatedBy,
      updatedAt: meta.updatedAt
    };
  },

  /**
   * Update a settings group, stamp metadata, and record an audit entry.
   * @param {string} key
   * @param {any} value
   */
  async updateGroup(key, value) {
    await delay();
    const existing = get('settings', key);
    if (!existing) throw serviceError(`Settings group "${key}" not found.`, 'NOT_FOUND', 404);
    const actor = getActor();
    const updatedAt = new Date().toISOString();
    const updated = update('settings', key, {
      value,
      updatedBy: actor.actorName,
      updatedAt
    });
    recordAudit({
      action: 'settings.update',
      entity: 'settings',
      entityId: key,
      before: existing.value,
      after: updated.value
    });
    publish('settings:updated', {
      key,
      value: updated.value,
      updatedBy: actor.actorName,
      updatedAt
    });
    return updated.value;
  },

  /**
   * Resolve a configurable UI label (for regulatory wording).
   */
  async getLabel(labelKey, fallback = '') {
    await delay(0);
    const labels = get('settings', 'labels')?.value || {};
    return labels[labelKey] || fallback || labelKey;
  },

  /**
   * Resolve effective interest rate (%) for packageId + termMonths.
   */
  async getEffectiveInterestRate(packageId, termMonths) {
    await delay();
    const map = settingsListToMap(getAll('settings'));
    return calcRate(map, packageId, termMonths);
  },

  /**
   * Live interest & payout simulator used in Settings and previews.
   * Supports either principal directly or dailyAmount (deriving working days from company.workingDays),
   * and optional unsaved previewSettings overrides.
   */
  async simulateInterest({ dailyAmount = null, principal = null, packageId, termMonths, isMatured = true, previewSettings = null }) {
    await delay();
    const baseMap = settingsListToMap(getAll('settings'));
    const map = previewSettings ? { ...baseMap, ...previewSettings } : baseMap;
    const daysPerWeek = Math.max(1, (map.company?.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']).length);
    const workingDaysCount = Math.round(daysPerWeek * 4.333 * Number(termMonths || 0));

    const resolvedPrincipal = dailyAmount !== null && dailyAmount !== undefined && Number(dailyAmount) > 0
      ? Math.round(Number(dailyAmount) * workingDaysCount)
      : Number(principal || 0);

    const maturedSim = calculateBookletInterest(
      {
        id: 'SIM',
        packageId,
        termMonths,
        startDate: '2020-01-01',
        maturityDate: '2020-06-01',
        balance: resolvedPrincipal,
        status: 'matured'
      },
      [],
      map
    );

    const earlySim = calculateBookletInterest(
      {
        id: 'SIM',
        packageId,
        termMonths,
        startDate: new Date().toISOString().slice(0, 10),
        maturityDate: '2099-01-01',
        balance: resolvedPrincipal,
        status: 'active'
      },
      [],
      map
    );

    const primary = isMatured ? maturedSim : earlySim;
    return {
      ...primary,
      projectedPrincipal: resolvedPrincipal,
      workingDaysCount,
      maturity: maturedSim,
      early: earlySim
    };
  },

  /**
   * Live commission simulator for Settings Commission tab.
   */
  async simulateCommission({ agentId, fromDate = '', toDate = '', previewCommission = null }) {
    await delay();
    const agent = get('agents', agentId);
    if (!agent) throw serviceError('Agent not found.', 'NOT_FOUND', 404);
    const baseMap = settingsListToMap(getAll('settings'));
    const map = previewCommission ? { ...baseMap, commission: previewCommission } : baseMap;

    const cols = getAll('collections').filter((c) => {
      if (c.agentId !== agentId || c.status === 'reversed') return false;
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

    const calc = calculateAgentCommission(agent, cols, newCustomers, map);
    return {
      agentId: agent.id,
      agentName: agent.name,
      zone: agent.zone,
      visits: cols.length,
      ...calc
    };
  },

  /**
   * Reset the entire mock DB back to deterministic seed data (Super Admin).
   */
  async resetDemoData() {
    await delay();
    const meta = dbResetDemoData();
    publish('db:reset', meta);
    return meta;
  }
};
