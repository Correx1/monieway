import { batch, get, getAll, insert, update } from '../db/db.js';
import { calculateContinuity, evaluateGrantEligibility } from './calculations.js';
import { delay, getActor, getSettingsMap, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

export const GRANT_STAGE_META = {
  pending: { label: 'Submitted', shortLabel: 'Submitted', stepIndex: 0 },
  screening: { label: 'Verification', shortLabel: 'Verification', stepIndex: 1 },
  committee_review: { label: 'Committee review', shortLabel: 'Committee', stepIndex: 2 },
  approved: { label: 'Approved', shortLabel: 'Approved', stepIndex: 3 },
  disbursed: { label: 'Disbursed', shortLabel: 'Disbursed', stepIndex: 4 },
  declined: { label: 'Declined', shortLabel: 'Declined', stepIndex: -1 },
  not_applied: { label: 'Not applied', shortLabel: 'Not applied', stepIndex: -1 }
};

export const GRANT_STAGE_ORDER = ['pending', 'screening', 'committee_review', 'approved', 'disbursed'];

export const GRANT_CATEGORIES = [
  'Business expansion',
  'Equipment & machinery',
  'Inventory & working capital',
  'Agribusiness & cold-chain',
  'Skills & certification',
  'Personal / household support'
];

export const GRANT_PAYOUT_CHANNELS = [
  { value: 'bank_transfer', label: 'Bank transfer' },
  { value: 'cash_pickup', label: 'Cash pickup at branch' }
];

const PIPELINE_STATUSES = new Set(['pending', 'screening', 'committee_review']);

function inferCategoryFromText(text = '') {
  const s = String(text || '').toLowerCase();
  if (s.includes('freezer') || s.includes('cold') || s.includes('agro') || s.includes('food')) {
    return 'Agribusiness & cold-chain';
  }
  if (s.includes('machine') || s.includes('equipment') || s.includes('salon') || s.includes('tool') || s.includes('generator')) {
    return 'Equipment & machinery';
  }
  if (s.includes('stock') || s.includes('inventory') || s.includes('shelf') || s.includes('stall') || s.includes('wholesale')) {
    return 'Inventory & working capital';
  }
  if (s.includes('training') || s.includes('school') || s.includes('certif') || s.includes('tuition')) {
    return 'Skills & certification';
  }
  return 'Business expansion';
}

function buildFallbackBudgetItems(requestedAmount, title = '') {
  const total = Math.max(0, Number(requestedAmount || 0));
  if (total <= 0) return [];
  const primary = Math.round(total * 0.65);
  const secondary = Math.round(total * 0.25);
  const tertiary = Math.max(0, total - primary - secondary);
  const items = [
    { item: title ? `Core procurement (${title.slice(0, 38)})` : 'Core equipment & procurement', amount: primary },
    { item: 'Inventory buffer & setup materials', amount: secondary }
  ];
  if (tertiary > 0) {
    items.push({ item: 'Logistics, installation & contingency', amount: tertiary });
  }
  return items;
}

function buildFallbackPurpose(shortText = '', category = '') {
  const clean = String(shortText || '').trim();
  if (clean.length >= 65) return clean;
  if (!clean) {
    return 'Working capital and productive asset deployment supported by continuous daily savings history.';
  }
  return `${clean}. Funds will be deployed directly into ${category.toLowerCase() || 'business operations'} to increase weekly turnover, stabilise stock availability, and strengthen household cashflow.`;
}

function computeRiskBand(totalScore) {
  const score = Number(totalScore || 0);
  if (score >= 75) return 'Strong';
  if (score >= 50) return 'Moderate';
  return 'Weak';
}

export function normalizeScorecard(raw, fallbackRecommended = 0) {
  if (!raw || typeof raw !== 'object') return null;
  const consistency = Math.min(35, Math.max(0, Number(raw.consistency || 0)));
  const tenureVolume = Math.min(25, Math.max(0, Number(raw.tenureVolume || 0)));
  const viabilityImpact = Math.min(25, Math.max(0, Number(raw.viabilityImpact || 0)));
  const endorsement = Math.min(15, Math.max(0, Number(raw.endorsement || 0)));
  const total = consistency + tenureVolume + viabilityImpact + endorsement;
  return {
    consistency,
    tenureVolume,
    viabilityImpact,
    endorsement,
    total,
    riskBand: raw.riskBand || computeRiskBand(total),
    recommendedAmount: Number(raw.recommendedAmount ?? fallbackRecommended ?? 0),
    notes: String(raw.notes || '').trim(),
    scoredBy: raw.scoredBy || 'Committee',
    scoredAt: raw.scoredAt || new Date().toISOString()
  };
}

function buildFallbackStageHistory(app, customerName = 'Applicant') {
  const createdAt = app.createdAt || new Date().toISOString();
  const history = [
    {
      stage: 'pending',
      label: 'Application submitted',
      actor: customerName,
      note: app.title || app.purpose || 'Proposal submitted for grant cycle review',
      at: createdAt
    }
  ];

  if (['screening', 'committee_review', 'approved', 'disbursed'].includes(app.status)) {
    history.push({
      stage: 'screening',
      label: 'Field & document verification',
      actor: app.verification?.verifiedBy || 'Operations Reviewer',
      note: app.verification?.notes || 'Booklet continuity, customer identity, and stated business premises verified.',
      at: app.verification?.verifiedAt || createdAt
    });
  }

  if (['committee_review', 'approved', 'disbursed'].includes(app.status)) {
    history.push({
      stage: 'committee_review',
      label: 'Committee appraisal',
      actor: app.scorecard?.scoredBy || 'Grant Committee',
      note: app.scorecard?.notes || 'Technical scorecard and fund allocation reviewed against cycle pool.',
      at: app.scorecard?.scoredAt || app.decidedAt || createdAt
    });
  }

  if (app.status === 'approved' || app.status === 'disbursed') {
    history.push({
      stage: 'approved',
      label: 'Award approved',
      actor: app.decidedBy || 'Founder',
      note: app.decisionNote || 'Grant award approved against active profit cycle pool.',
      at: app.decidedAt || createdAt
    });
  } else if (app.status === 'declined') {
    history.push({
      stage: 'declined',
      label: 'Application declined',
      actor: app.decidedBy || 'Founder',
      note: app.decisionNote || 'Application declined during review.',
      at: app.decidedAt || createdAt
    });
  }

  if (app.status === 'disbursed') {
    history.push({
      stage: 'disbursed',
      label: 'Grant disbursed',
      actor: app.disbursement?.recordedBy || 'Finance & Ops',
      note: app.disbursementReference ? `Payment reference ${app.disbursementReference}` : 'Funds disbursed to saver.',
      at: app.disbursedAt || createdAt
    });
  }

  return history;
}

export function normalizeApplication(app, customer = null) {
  if (!app) return null;
  const rawTitle = String(app.title || app.purpose || 'Grant proposal').trim();
  const category = app.category || inferCategoryFromText(`${rawTitle} ${app.purpose || ''}`);
  const requestedAmount = Number(app.requestedAmount || 0);
  const budgetItems = Array.isArray(app.budgetItems) && app.budgetItems.length > 0
    ? app.budgetItems.map((b) => ({ item: String(b.item || 'Line item').trim(), amount: Number(b.amount || 0) }))
    : buildFallbackBudgetItems(requestedAmount, rawTitle);

  const stagePassedVerification = ['committee_review', 'approved', 'disbursed'].includes(app.status);
  const rawVer = app.verification && typeof app.verification === 'object' ? app.verification : {};
  const verification = {
    continuityVerified: rawVer.continuityVerified ?? stagePassedVerification,
    businessVerified: rawVer.businessVerified ?? stagePassedVerification,
    identityVerified: rawVer.identityVerified ?? stagePassedVerification,
    budgetVerified: rawVer.budgetVerified ?? stagePassedVerification,
    agentEndorsed: rawVer.agentEndorsed ?? stagePassedVerification,
    notes: String(rawVer.notes || (stagePassedVerification ? 'Continuity ledger and active trade location verified.' : '')).trim(),
    verifiedBy: rawVer.verifiedBy || (stagePassedVerification ? 'Operations Reviewer' : ''),
    verifiedAt: rawVer.verifiedAt || (stagePassedVerification ? app.createdAt : null)
  };

  let scorecard = normalizeScorecard(app.scorecard, app.approvedAmount || requestedAmount);
  if (!scorecard && ['approved', 'disbursed', 'declined'].includes(app.status)) {
    const isDeclined = app.status === 'declined';
    scorecard = normalizeScorecard({
      consistency: isDeclined ? 22 : 31,
      tenureVolume: isDeclined ? 14 : 21,
      viabilityImpact: isDeclined ? 12 : 21,
      endorsement: isDeclined ? 8 : 13,
      recommendedAmount: isDeclined ? 0 : (app.approvedAmount || requestedAmount),
      notes: isDeclined ? (app.decisionNote || 'Budget scope requires refinement for next cycle.') : 'Strong saving consistency and clear productive deployment plan.',
      scoredBy: 'Grant Committee',
      scoredAt: app.decidedAt || app.createdAt
    });
  }

  const rawPayout = app.payoutDetails && typeof app.payoutDetails === 'object' ? app.payoutDetails : {};
  const payoutMethod = app.payoutMethod || 'bank_transfer';
  const payoutDetails = {
    bankName: rawPayout.bankName || 'Moniepoint MFB',
    accountNumber: rawPayout.accountNumber || '8034192045',
    accountName: rawPayout.accountName || customer?.name || '',
    branch: rawPayout.branch || 'Asaba Main Office'
  };

  const rawDisb = app.disbursement && typeof app.disbursement === 'object' ? app.disbursement : {};
  const disbursement = {
    channel: rawDisb.channel || payoutMethod,
    reference: rawDisb.reference || app.disbursementReference || '',
    date: rawDisb.date || (app.disbursedAt ? String(app.disbursedAt).slice(0, 10) : ''),
    trancheNote: rawDisb.trancheNote || '',
    recordedBy: rawDisb.recordedBy || (app.disbursedAt ? 'Finance & Ops' : '')
  };

  const rawImpact = app.impactCheckIn && typeof app.impactCheckIn === 'object' ? app.impactCheckIn : {};
  const impactCheckIn = {
    completed: Boolean(rawImpact.completed),
    date: rawImpact.date || null,
    outcomeNote: String(rawImpact.outcomeNote || '').trim(),
    recordedBy: rawImpact.recordedBy || ''
  };

  const stageHistory = Array.isArray(app.stageHistory) && app.stageHistory.length > 0
    ? app.stageHistory
    : buildFallbackStageHistory({ ...app, title: rawTitle, verification, scorecard, disbursement }, customer?.name || 'Applicant');

  return {
    ...app,
    title: rawTitle,
    category,
    purpose: buildFallbackPurpose(app.purpose || rawTitle, category),
    impactSummary: String(app.impactSummary || 'Expected to expand daily operating capacity, lift weekly net revenue by 20–30%, and maintain timely daily Ajo contributions.').trim(),
    timelineDays: Number(app.timelineDays || 60),
    budgetItems,
    requestedAmount,
    approvedAmount: Number(app.approvedAmount || 0),
    payoutMethod,
    payoutDetails,
    attachmentName: app.attachmentName || '',
    attachmentDataUrl: app.attachmentDataUrl || '',
    verification,
    scorecard,
    disbursement,
    impactCheckIn,
    stageHistory
  };
}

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
    const pipelineApps = apps.filter((a) => PIPELINE_STATUSES.has(a.status));
    const byStage = {
      all: apps.length,
      pending: apps.filter((a) => a.status === 'pending').length,
      screening: apps.filter((a) => a.status === 'screening').length,
      committee_review: apps.filter((a) => a.status === 'committee_review').length,
      approved: apps.filter((a) => a.status === 'approved').length,
      disbursed: apps.filter((a) => a.status === 'disbursed').length,
      declined: apps.filter((a) => a.status === 'declined').length
    };

    return {
      activeCycle: active,
      poolAmount,
      awardedAmount,
      disbursedAmount,
      remainingPool: Math.max(0, poolAmount - awardedAmount),
      utilizationPercent: poolAmount > 0 ? Math.min(100, Math.round((awardedAmount / poolAmount) * 100)) : 0,
      pipelineCount: pipelineApps.length,
      pipelineRequestedAmount: pipelineApps.reduce((s, a) => s + Number(a.requestedAmount || 0), 0),
      byStage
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
    let rows = getAll('grantApplications').map((raw) => {
      const cus = customers.get(raw.customerId) || null;
      const norm = normalizeApplication(raw, cus);
      return {
        ...norm,
        customerName: cus?.name || 'Unknown'
      };
    });

    if (search && String(search).trim()) {
      const q = String(search).trim().toLowerCase();
      rows = rows.filter((r) =>
        String(r.id).toLowerCase().includes(q) ||
        String(r.customerName).toLowerCase().includes(q) ||
        String(r.title || '').toLowerCase().includes(q) ||
        String(r.purpose || '').toLowerCase().includes(q) ||
        String(r.category || '').toLowerCase().includes(q) ||
        String(r.bookletId || '').toLowerCase().includes(q)
      );
    }

    if (filters.status === 'in_pipeline') {
      rows = rows.filter((r) => PIPELINE_STATUSES.has(r.status));
    } else if (filters.status) {
      rows = rows.filter((r) => r.status === filters.status);
    }
    if (filters.category) rows = rows.filter((r) => r.category === filters.category);
    if (filters.customerId) rows = rows.filter((r) => r.customerId === filters.customerId);

    if (sortBy) {
      rows.sort((a, b) => {
        const av = sortBy === 'score' ? (a.scorecard?.total ?? -1) : a[sortBy];
        const bv = sortBy === 'score' ? (b.scorecard?.total ?? -1) : b[sortBy];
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
    const raw = get('grantApplications', applicationId);
    if (!raw) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);

    const customer = get('customers', raw.customerId);
    const app = normalizeApplication(raw, customer);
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

    const grants = getAll('grants');
    const apps = getAll('grantApplications');
    const active = grants.find((g) => g.status === 'active') || grants[0] || null;
    const poolAmount = Number(active?.poolAmount || 0);
    const awardedAmount = apps
      .filter((a) => a.status === 'approved' || a.status === 'disbursed')
      .reduce((s, a) => s + Number(a.approvedAmount || 0), 0);

    return {
      ...app,
      customer,
      agentName: agent?.name || 'Unassigned',
      booklet,
      eligibilitySnapshot: {
        ...eligibility,
        missedDays: cont.missedDays,
        totalBalance
      },
      poolSnapshot: {
        poolAmount,
        awardedAmount,
        remainingPool: Math.max(0, poolAmount - awardedAmount)
      }
    };
  },

  async apply({
    customerId,
    bookletId = null,
    title = '',
    category = 'Business expansion',
    purpose = '',
    impactSummary = '',
    timelineDays = 60,
    budgetItems = null,
    requestedAmount = 0,
    payoutMethod = 'bank_transfer',
    payoutDetails = null,
    attachmentName = '',
    attachmentDataUrl = '',
    notes = ''
  }) {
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

    const cleanPurpose = String(purpose || '').trim();
    const cleanTitle = String(title || cleanPurpose).trim();
    if (!cleanTitle) {
      throw serviceError('Proposal title or purpose of grant is required.', 'VALIDATION_ERROR', 400);
    }

    let cleanedBudget = [];
    let resolvedRequested = Number(requestedAmount || 0);
    if (Array.isArray(budgetItems) && budgetItems.length > 0) {
      cleanedBudget = budgetItems
        .map((row) => ({ item: String(row.item || '').trim(), amount: Number(row.amount || 0) }))
        .filter((row) => row.item && Number.isFinite(row.amount) && row.amount > 0);
      if (cleanedBudget.length === 0) {
        throw serviceError('Add at least one budget line item with a positive amount.', 'VALIDATION_ERROR', 400);
      }
      resolvedRequested = cleanedBudget.reduce((s, row) => s + row.amount, 0);
    }

    if (!Number.isFinite(resolvedRequested) || resolvedRequested <= 0) {
      throw serviceError('Requested grant amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const now = new Date().toISOString();
    const activeGrant = getAll('grants').find((g) => g.status === 'active') || getAll('grants')[0];
    const created = insert('grantApplications', {
      id: nextEntityId('gap'),
      grantId: activeGrant?.id || null,
      customerId,
      bookletId: bookletId || eligibility.qualifyingBookletIds[0] || null,
      continuousMonths: eligibility.continuousMonths,
      title: cleanTitle,
      category: String(category || inferCategoryFromText(cleanTitle)).trim(),
      requestedAmount: resolvedRequested,
      approvedAmount: 0,
      purpose: cleanPurpose || cleanTitle,
      impactSummary: String(impactSummary || '').trim(),
      timelineDays: Math.max(7, Number(timelineDays || 60)),
      budgetItems: cleanedBudget.length > 0 ? cleanedBudget : buildFallbackBudgetItems(resolvedRequested, cleanTitle),
      payoutMethod: payoutMethod || 'bank_transfer',
      payoutDetails: payoutDetails || {
        bankName: '',
        accountNumber: '',
        accountName: customer.name,
        branch: 'Asaba Main Office'
      },
      attachmentName: String(attachmentName || '').trim(),
      attachmentDataUrl: String(attachmentDataUrl || ''),
      notes: String(notes || '').trim(),
      status: 'pending',
      verification: {
        continuityVerified: false,
        businessVerified: false,
        identityVerified: false,
        budgetVerified: false,
        agentEndorsed: false,
        notes: '',
        verifiedBy: '',
        verifiedAt: null
      },
      scorecard: null,
      disbursement: null,
      impactCheckIn: null,
      stageHistory: [
        {
          stage: 'pending',
          label: 'Application submitted',
          actor: customer.name,
          note: cleanTitle,
          at: now
        }
      ],
      decisionNote: '',
      decidedBy: null,
      createdAt: now,
      disbursedAt: null,
      disbursementReference: ''
    });

    recordAudit({ action: 'grants.apply', entity: 'grantApplications', entityId: created.id, after: created });
    publish('grants:updated', created);
    return normalizeApplication(created, customer);
  },

  async advanceStage(applicationId, { targetStage, note = '', verification = null, scorecard = null } = {}) {
    await delay();
    const raw = get('grantApplications', applicationId);
    if (!raw) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    const customer = get('customers', raw.customerId);
    const existing = normalizeApplication(raw, customer);

    const allowedTargets = {
      pending: ['screening'],
      screening: ['committee_review', 'pending'],
      committee_review: ['committee_review', 'screening']
    };
    const allowed = allowedTargets[existing.status] || [];
    if (!allowed.includes(targetStage)) {
      throw serviceError(`Cannot transition grant application from "${existing.status}" to "${targetStage}".`, 'INVALID_STATE', 409);
    }

    const actor = getActor();
    const now = new Date().toISOString();
    const nextVerification = verification
      ? {
          ...existing.verification,
          ...verification,
          verifiedBy: actor.actorName || actor.actorId,
          verifiedAt: now
        }
      : existing.verification;

    if (existing.status === 'screening' && targetStage === 'committee_review') {
      const checks = [
        nextVerification.continuityVerified,
        nextVerification.businessVerified,
        nextVerification.identityVerified,
        nextVerification.budgetVerified
      ];
      if (checks.some((c) => !c)) {
        throw serviceError('Complete all 4 verification checks before forwarding to committee review.', 'VALIDATION_ERROR', 400);
      }
    }

    const nextScorecard = scorecard
      ? normalizeScorecard({
          ...scorecard,
          scoredBy: actor.actorName || actor.actorId,
          scoredAt: now
        }, existing.requestedAmount)
      : existing.scorecard;

    const stageLabels = {
      pending: 'Returned to submitted queue',
      screening: existing.status === 'pending' ? 'Moved to verification' : 'Returned to verification',
      committee_review: existing.status === 'committee_review' ? 'Committee scorecard updated' : 'Forwarded to committee review'
    };

    const nextHistory = [
      ...(existing.stageHistory || []),
      {
        stage: targetStage,
        label: stageLabels[targetStage] || 'Stage updated',
        actor: actor.actorName || actor.actorId || 'Staff',
        note: String(note || nextScorecard?.notes || nextVerification?.notes || '').trim(),
        at: now
      }
    ];

    const updated = update('grantApplications', applicationId, {
      status: targetStage,
      verification: nextVerification,
      scorecard: nextScorecard,
      stageHistory: nextHistory
    });

    recordAudit({
      action: 'grants.stage_change',
      entity: 'grantApplications',
      entityId: applicationId,
      before: raw,
      after: updated
    });
    publish('grants:updated', updated);
    return normalizeApplication(updated, customer);
  },

  async decideApplication(applicationId, { decision, approvedAmount = 0, decisionNote = '', scorecard = null }) {
    await delay();
    const raw = get('grantApplications', applicationId);
    if (!raw) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    if (!PIPELINE_STATUSES.has(raw.status)) {
      throw serviceError('Grant application has already been decided.', 'INVALID_STATE', 409);
    }
    if (decision !== 'approved' && decision !== 'declined') {
      throw serviceError('Decision must be "approved" or "declined".', 'VALIDATION_ERROR', 400);
    }
    if (decision === 'declined' && (!decisionNote || !String(decisionNote).trim())) {
      throw serviceError('A decision note is required when declining a grant application.', 'VALIDATION_ERROR', 400);
    }

    const customer = get('customers', raw.customerId);
    const existing = normalizeApplication(raw, customer);
    const resolvedAmount = decision === 'approved' ? Number(approvedAmount || existing.requestedAmount) : 0;
    if (decision === 'approved' && (!Number.isFinite(resolvedAmount) || resolvedAmount <= 0)) {
      throw serviceError('Approved amount must be greater than zero.', 'VALIDATION_ERROR', 400);
    }

    const actor = getActor();
    const now = new Date().toISOString();
    const nextScorecard = scorecard
      ? normalizeScorecard({
          ...scorecard,
          recommendedAmount: resolvedAmount,
          scoredBy: actor.actorName || actor.actorId,
          scoredAt: now
        }, resolvedAmount)
      : existing.scorecard;

    const nextHistory = [
      ...(existing.stageHistory || []),
      {
        stage: decision,
        label: decision === 'approved' ? 'Award approved' : 'Application declined',
        actor: actor.actorName || actor.actorId || 'Founder',
        note: String(decisionNote || '').trim() || (decision === 'approved' ? 'Approved for payout' : ''),
        at: now
      }
    ];

    const updated = update('grantApplications', applicationId, {
      status: decision,
      approvedAmount: resolvedAmount,
      decisionNote: String(decisionNote || '').trim(),
      decidedBy: actor.actorId,
      decidedAt: now,
      scorecard: nextScorecard,
      stageHistory: nextHistory
    });

    recordAudit({ action: 'grants.decide', entity: 'grantApplications', entityId: applicationId, before: raw, after: updated });
    publish('grants:updated', updated);
    return normalizeApplication(updated, customer);
  },

  async recordDisbursement(applicationId, { disbursementDate = '', reference = '', channel = 'bank_transfer', trancheNote = '' } = {}) {
    await delay();
    const raw = get('grantApplications', applicationId);
    if (!raw) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    if (raw.status !== 'approved') {
      throw serviceError('Only approved grant applications can be disbursed.', 'INVALID_STATE', 409);
    }
    if (!reference || !String(reference).trim()) {
      throw serviceError('Disbursement reference is required.', 'VALIDATION_ERROR', 400);
    }

    const customer = get('customers', raw.customerId);
    const existing = normalizeApplication(raw, customer);
    const actor = getActor();
    const now = new Date().toISOString();
    const disbursedAt = disbursementDate
      ? new Date(`${disbursementDate}T12:00:00`).toISOString()
      : now;
    const cleanRef = String(reference).trim();
    const cleanNote = String(trancheNote || '').trim();

    const disbursement = {
      channel: channel || existing.payoutMethod || 'bank_transfer',
      reference: cleanRef,
      date: disbursementDate || now.slice(0, 10),
      trancheNote: cleanNote,
      recordedBy: actor.actorName || actor.actorId || 'Finance & Ops'
    };

    const nextHistory = [
      ...(existing.stageHistory || []),
      {
        stage: 'disbursed',
        label: 'Grant disbursed',
        actor: disbursement.recordedBy,
        note: cleanNote ? `${cleanRef} — ${cleanNote}` : `Ref: ${cleanRef}`,
        at: disbursedAt
      }
    ];

    const updated = batch(() => {
      const app = update('grantApplications', applicationId, {
        status: 'disbursed',
        disbursedAt,
        disbursementReference: cleanRef,
        disbursement,
        stageHistory: nextHistory
      });
      if (raw.grantId) {
        const grant = get('grants', raw.grantId);
        if (grant) {
          update('grants', grant.id, {
            disbursedAmount: Number(grant.disbursedAmount || 0) + Number(raw.approvedAmount || 0)
          });
        }
      }
      recordAudit({ action: 'grants.disburse', entity: 'grantApplications', entityId: applicationId, after: app });
      return app;
    });
    publish('grants:updated', updated);
    return normalizeApplication(updated, customer);
  },

  async recordImpactCheckIn(applicationId, { outcomeNote = '', verified = true } = {}) {
    await delay();
    const raw = get('grantApplications', applicationId);
    if (!raw) throw serviceError('Grant application not found.', 'NOT_FOUND', 404);
    if (raw.status !== 'disbursed') {
      throw serviceError('Impact check-ins can only be logged for disbursed grants.', 'INVALID_STATE', 409);
    }
    const cleanOutcome = String(outcomeNote || '').trim();
    if (!cleanOutcome) {
      throw serviceError('Enter an impact observation before saving check-in.', 'VALIDATION_ERROR', 400);
    }

    const customer = get('customers', raw.customerId);
    const existing = normalizeApplication(raw, customer);
    const actor = getActor();
    const now = new Date().toISOString();

    const impactCheckIn = {
      completed: Boolean(verified),
      date: now,
      outcomeNote: cleanOutcome,
      recordedBy: actor.actorName || actor.actorId || 'Operations'
    };

    const nextHistory = [
      ...(existing.stageHistory || []),
      {
        stage: 'disbursed',
        label: 'Post-disbursement impact check-in',
        actor: impactCheckIn.recordedBy,
        note: cleanOutcome,
        at: now
      }
    ];

    const updated = update('grantApplications', applicationId, {
      impactCheckIn,
      stageHistory: nextHistory
    });

    recordAudit({ action: 'grants.impact_checkin', entity: 'grantApplications', entityId: applicationId, before: raw, after: updated });
    publish('grants:updated', updated);
    return normalizeApplication(updated, customer);
  }
};
