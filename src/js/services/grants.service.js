import { batch, get, getAll, insert, update } from '../db/db.js';
import { calculateContinuity, evaluateGrantEligibility } from './calculations.js';
import { delay, getActor, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

export const grantsService = {
  async getPolicy() {
    await delay();
    return get('settings', 'grantPolicy')?.value || null;
  },

  async getPoolSummary() {
    await delay();
    const grants = getAll('grants');
    const apps = getAll('grantApplications');
    const active = grants.find((g) => g.status === 'active') || grants[0] || null;
    const poolAmount = Number(active?.poolAmount || 0);
    const awardedAmount = apps
      .filter((a) => a.status === 'approved' || a.status === 'disbursed')
      .reduce((s, a) => s + Number(a.approvedAmount || 0), 0);
    const disbursedAmount = apps
      .filter((a) => a.status === 'disbursed')
      .reduce((s, a) => s + Number(a.approvedAmount || 0), 0);

    return {
      activeCycle: active,
      poolAmount,
      awardedAmount,
      disbursedAmount,
      remainingPool: Math.max(0, poolAmount - awardedAmount)
    };
  },

  async adjustPool({ poolAmount, cycleLabel = '', note = '' }) {
    await delay();
    const amount = Number(poolAmount);
    if (!Number.isFinite(amount) || amount < 0) {
      throw serviceError('Grant pool amount must be zero or greater.', 'VALIDATION_ERROR', 400);
    }

    const grants = getAll('grants');
    const active = grants.find((g) => g.status === 'active') || grants[0];
    if (!active) throw serviceError('No active grant cycle found.', 'NOT_FOUND', 404);

    const updated = update('grants', active.id, {
      poolAmount: amount,
      ...(cycleLabel ? { cycleLabel: String(cycleLabel).trim() } : {}),
      adjustmentNote: String(note || '').trim()
    });

    recordAudit({
      action: 'grants.pool_adjust',
      entity: 'grants',
      entityId: active.id,
      before: active,
      after: updated
    });
    publish('grants:updated', updated);
    return updated;
  },

  async listEligibleCustomers() {
    await delay();
    const settingsMap = getSettingsMap();
    const customers = getAll('customers').filter((c) => c.status === 'active');
    const agents = new Map(getAll('agents').map((a) => [a.id, a]));
    const booklets = getAll('booklets');
    const collections = getAll('collections');
    const apps = getAll('grantApplications');

    const latestAppByCustomer = new Map();
    for (const app of apps) {
      const prev = latestAppByCustomer.get(app.customerId);
      if (!prev || String(app.createdAt) > String(prev.createdAt)) {
        latestAppByCustomer.set(app.customerId, app);
      }
    }

    return customers
      .map((cus) => {
        const elig = evaluateGrantEligibility(cus, booklets, collections, settingsMap);
        if (!elig.eligible) return null;

        const cusBooklets = booklets.filter(
          (b) => b.customerId === cus.id && (b.status === 'active' || b.status === 'matured')
        );
        const totalBalance = cusBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
        const primaryBooklet = booklets.find((b) => b.id === elig.qualifyingBookletIds[0]);
        const cont = primaryBooklet ? calculateContinuity(primaryBooklet, collections, settingsMap) : { missedDays: 0 };

        return {
          customer: cus,
          customerId: cus.id,
          customerName: cus.name,
          phone: cus.phone,
          agentName: agents.get(cus.agentId)?.name || 'Unassigned',
          totalBalance,
          missedDays: cont.missedDays,
          applicationStatus: latestAppByCustomer.get(cus.id)?.status || 'not_applied',
          ...elig
        };
      })
      .filter(Boolean);
  },

  async listApplications(query = {}) {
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
    let rows = getAll('grantApplications').map((a) => ({
      ...a,
      customerName: customers.get(a.customerId)?.name || 'Unknown'
    }));

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((r) =>
        String(r.id).toLowerCase().includes(q) ||
        String(r.customerName).toLowerCase().includes(q) ||
        String(r.purpose || '').toLowerCase().includes(q) ||
        String(r.bookletId || '').toLowerCase().includes(q)
      );
    }

    if (filters.status) rows = rows.filter((r) => r.status === filters.status);
    if (filters.customerId) rows = rows.filter((r) => r.customerId === filters.customerId);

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

  async getApplicationById(applicationId) {
    await delay();
    const app = get('grantApplications', applicationId);
    if (!app) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);

    const customer = get('customers', app.customerId);
    const agent = customer?.agentId ? get('agents', customer.agentId) : null;
    const booklet = app.bookletId ? get('booklets', app.bookletId) : null;
    const settingsMap = getSettingsMap();
    const allBooklets = getAll('booklets');
    const allCollections = getAll('collections');
    const eligibility = customer
      ? evaluateGrantEligibility(customer, allBooklets, allCollections, settingsMap)
      : { eligible: false, continuousMonths: app.continuousMonths, qualifyingBookletIds: [], reasons: [] };

    const customerBooklets = allBooklets.filter((b) => b.customerId === app.customerId);
    const totalBalance = customerBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
    const cont = booklet ? calculateContinuity(booklet, allCollections, settingsMap) : { missedDays: 0 };

    return {
      ...app,
      customer,
      agentName: agent?.name || 'Unassigned',
      booklet,
      eligibilitySnapshot: {
        ...eligibility,
        missedDays: cont.missedDays,
        totalBalance
      }
    };
  },

  async apply({ customerId, bookletId = null, requestedAmount, purpose, notes = '' }) {
    await delay();
    const customer = get('customers', customerId);
    if (!customer) throw serviceError('Customer not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    if (settingsMap.grantPolicy?.enabled === false) {
      throw serviceError('Grant applications are currently disabled in Settings.', 'FORBIDDEN', 403);
    }
    const booklets = getAll('booklets');
    const collections = getAll('collections');
    const eligibility = evaluateGrantEligibility(customer, booklets, collections, settingsMap);
    if (!eligibility.eligible) {
      throw serviceError(eligibility.reasons[0] || 'Customer is not yet eligible for a Grant.', 'NOT_ELIGIBLE', 400);
    }
    if (!purpose || !String(purpose).trim()) {
      throw serviceError('Purpose of grant is required.', 'VALIDATION_ERROR', 400);
    }

    const activeGrant = getAll('grants').find((g) => g.status === 'active') || getAll('grants')[0];
    const created = insert('grantApplications', {
      id: nextEntityId('gap'),
      grantId: activeGrant?.id || null,
      customerId,
      bookletId: bookletId || eligibility.qualifyingBookletIds[0] || null,
      continuousMonths: eligibility.continuousMonths,
      requestedAmount: Number(requestedAmount || 0),
      approvedAmount: 0,
      purpose: String(purpose).trim(),
      notes: String(notes || '').trim(),
      status: 'pending',
      decisionNote: '',
      decidedBy: null,
      createdAt: new Date().toISOString(),
      disbursedAt: null,
      disbursementReference: ''
    });

    recordAudit({ action: 'grants.apply', entity: 'grantApplications', entityId: created.id, after: created });
    publish('grants:updated', created);
    return created;
  },

  async decideApplication(applicationId, { decision, approvedAmount = 0, decisionNote = '' }) {
    await delay();
    const existing = get('grantApplications', applicationId);
    if (!existing) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    if (existing.status !== 'pending') {
      throw serviceError('Grant application has already been decided.', 'INVALID_STATE', 409);
    }
    if (decision !== 'approved' && decision !== 'declined') {
      throw serviceError('Decision must be "approved" or "declined".', 'VALIDATION_ERROR', 400);
    }
    if (decision === 'declined' && (!decisionNote || !String(decisionNote).trim())) {
      throw serviceError('A decision note is required when declining a grant application.', 'VALIDATION_ERROR', 400);
    }
    const resolvedAmount = decision === 'approved' ? Number(approvedAmount || existing.requestedAmount) : 0;
    if (decision === 'approved' && (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0)) {
      throw serviceError('Approved amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const updated = update('grantApplications', applicationId, {
      status: decision,
      approvedAmount: resolvedAmount,
      decisionNote: String(decisionNote || '').trim(),
      decidedBy: actor.actorId,
      decidedAt: new Date().toISOString()
    });
    recordAudit({ action: 'grants.decide', entity: 'grantApplications', entityId: applicationId, before: existing, after: updated });
    publish('grants:updated', updated);
    return updated;
  },

  async recordDisbursement(applicationId, { disbursementDate = '', reference = '' } = {}) {
    await delay();
    const existing = get('grantApplications', applicationId);
    if (!existing) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    if (existing.status !== 'approved') {
      throw serviceError('Only approved grant applications can be disbursed.', 'INVALID_STATE', 409);
    }
    if (!reference || !String(reference).trim()) {
      throw serviceError('Disbursement reference is required.', 'VALIDATION_ERROR', 400);
    }

    const disbursedAt = disbursementDate
      ? new Date(`${disbursementDate}T12:00:00`).toISOString()
      : new Date().toISOString();

    const updated = batch(() => {
      const app = update('grantApplications', applicationId, {
        status: 'disbursed',
        disbursedAt,
        disbursementReference: String(reference).trim()
      });
      if (existing.grantId) {
        const grant = get('grants', existing.grantId);
        if (grant) {
          update('grants', grant.id, {
            disbursedAmount: Number(grant.disbursedAmount || 0) + Number(existing.approvedAmount || 0)
          });
        }
      }
      recordAudit({ action: 'grants.disburse', entity: 'grantApplications', entityId: applicationId, after: app });
      return app;
    });
    publish('grants:updated', updated);
    return updated;
  }
};
