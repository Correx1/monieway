import dayjs from 'dayjs';

const DAY_INDEX_TO_NAME = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/**
 * Convert an array of settings rows ([{ key, value }]) into a plain lookup map.
 */
export function settingsListToMap(settingsRows = []) {
  const map = {};
  for (const row of settingsRows) {
    map[row.key] = row.value;
  }
  return map;
}

/**
 * Calculate the maturity date string (YYYY-MM-DD) for a booklet start date and term length.
 */
export function calculateMaturityDate(startDate, termMonths) {
  if (!startDate || !termMonths) return null;
  const d = dayjs(startDate);
  if (!d.isValid()) return null;
  return d.add(Number(termMonths), 'month').format('YYYY-MM-DD');
}

/**
 * Resolve effective interest rate (%) for a package + term from Settings.
 */
export function getEffectiveInterestRate(settingsMap, packageId, termMonths) {
  const terms = settingsMap?.terms?.items || [];
  const baseTerm = terms.find((t) => Number(t.months) === Number(termMonths));
  const baseRate = baseTerm ? Number(baseTerm.defaultInterestPercent || 0) : 0;

  const matrix = settingsMap?.interestMatrix || {};
  const pkgOverride = matrix.overrides?.[packageId];
  if (!pkgOverride || pkgOverride.inherit) {
    return baseRate;
  }
  const overrideRate = pkgOverride.rates?.[termMonths] ?? pkgOverride.rates?.[String(termMonths)];
  return overrideRate !== undefined && overrideRate !== null && overrideRate !== '' ? Number(overrideRate) : baseRate;
}

/**
 * Calculate running principal balance for a booklet from ledger collections.
 * Excludes reversed entries (which remain in the ledger for auditability).
 */
export function calculateRunningBalance(bookletId, collections = []) {
  let total = 0;
  for (const entry of collections) {
    if (entry.bookletId !== bookletId) continue;
    if (entry.status === 'reversed') continue;
    total += Number(entry.amount || 0);
  }
  return total;
}

/**
 * Evaluate continuity and missed working days for a booklet against Continuity Rules in Settings.
 */
export function calculateContinuity(booklet, collections = [], settingsMap = {}, asOfDate = new Date()) {
  if (!booklet || !booklet.startDate) {
    return {
      missedDays: 0,
      longestStreakBreak: 0,
      continuousMonths: 0,
      isBroken: false,
      eligibleForInterest: false,
      eligibleForGrant: false
    };
  }

  const workingDayNames = settingsMap?.company?.workingDays || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const continuity = settingsMap?.continuityRules || {
    missedDaysForBreak: 3,
    graceDaysPerMonth: 2,
    breakResetsInterest: true,
    breakResetsGrant: true
  };
  const minGrantMonths = Number(settingsMap?.grantPolicy?.minContinuousMonths ?? 6);

  const asOf = dayjs(asOfDate).startOf('day');
  const start = dayjs(booklet.startDate).startOf('day');
  if (asOf.isBefore(start)) {
    return {
      missedDays: 0,
      longestStreakBreak: 0,
      continuousMonths: 0,
      isBroken: false,
      eligibleForInterest: true,
      eligibleForGrant: false
    };
  }

  const paidDates = new Set(
    collections
      .filter((c) => c.bookletId === booklet.id && c.status !== 'reversed')
      .map((c) => c.date)
  );

  // Count missed working days and maximum consecutive missed working days since last break reset
  let totalMissed = 0;
  let consecutiveMissed = 0;
  let longestStreakBreak = 0;
  let lastBreakDate = null;

  const totalDays = asOf.diff(start, 'day');
  for (let offset = 0; offset <= totalDays; offset += 1) {
    const cursor = start.add(offset, 'day');
    const dayName = DAY_INDEX_TO_NAME[cursor.day()];
    if (!workingDayNames.includes(dayName)) continue;

    const dateStr = cursor.format('YYYY-MM-DD');
    if (paidDates.has(dateStr)) {
      consecutiveMissed = 0;
    } else {
      totalMissed += 1;
      consecutiveMissed += 1;
      if (consecutiveMissed > longestStreakBreak) {
        longestStreakBreak = consecutiveMissed;
      }
      if (consecutiveMissed >= Number(continuity.missedDaysForBreak || 3)) {
        lastBreakDate = cursor;
      }
    }
  }

  const elapsedMonths = Math.max(0, asOf.diff(start, 'month', true));
  const allowedGrace = Math.floor(Math.max(1, elapsedMonths)) * Number(continuity.graceDaysPerMonth || 0);
  const isBroken = Boolean(lastBreakDate) && totalMissed > allowedGrace;

  const continuousSince = isBroken && lastBreakDate ? lastBreakDate : start;
  const continuousMonths = Number(Math.max(0, asOf.diff(continuousSince, 'month', true)).toFixed(1));

  const eligibleForInterest = continuity.breakResetsInterest ? !isBroken : true;
  const grantQualifiedByContinuity = continuity.breakResetsGrant ? !isBroken : true;
  const eligibleForGrant = grantQualifiedByContinuity && continuousMonths >= minGrantMonths;

  return {
    missedDays: totalMissed,
    longestStreakBreak,
    continuousMonths,
    isBroken,
    eligibleForInterest,
    eligibleForGrant
  };
}

/**
 * Compute booklet principal, interest, forfeiture on early withdrawal, and payable total.
 */
export function calculateBookletInterest(booklet, collections = [], settingsMap = {}, asOfDate = new Date()) {
  if (!booklet) {
    return {
      principal: 0,
      ratePercent: 0,
      interestEarned: 0,
      interestForfeited: 0,
      fee: 0,
      payable: 0,
      isMatured: false,
      maturityDate: null,
      daysRemaining: 0
    };
  }

  const principal = collections.length > 0
    ? calculateRunningBalance(booklet.id, collections)
    : Number(booklet.balance || 0);

  const maturityDate = booklet.maturityDate || calculateMaturityDate(booklet.startDate, booklet.termMonths);
  const asOf = dayjs(asOfDate).startOf('day');
  const mat = maturityDate ? dayjs(maturityDate).startOf('day') : asOf;
  const isMatured = booklet.status === 'matured' || !asOf.isBefore(mat);
  const daysRemaining = isMatured ? 0 : Math.max(0, mat.diff(asOf, 'day'));

  const ratePercent = getEffectiveInterestRate(settingsMap, booklet.packageId, booklet.termMonths);
  const basis = settingsMap?.interestMatrix?.basis || 'final_principal_at_maturity';
  const earlyRule = settingsMap?.terms?.earlyWithdrawalRule
    || (settingsMap?.terms?.earlyWithdrawalForfeitsInterest === false ? 'full_interest' : 'forfeit_all');
  const earlyPartialPercent = Number(settingsMap?.terms?.earlyWithdrawalPartialPercent || 0);
  const todayCap = dayjs().startOf('day');
  const continuityAsOf = asOf.isAfter(todayCap) ? todayCap : asOf;
  const continuity = collections.length > 0
    ? calculateContinuity(booklet, collections, settingsMap, continuityAsOf)
    : { isBroken: false, eligibleForInterest: true };

  // Running basis applies a conservative 0.85x factor vs final principal at maturity for demo clarity
  const basisFactor = basis === 'running' ? 0.85 : 1;
  const grossInterest = Math.round(((principal * ratePercent) / 100) * basisFactor);

  let interestEarned = 0;
  let interestForfeited = 0;

  if (!continuity.eligibleForInterest) {
    interestEarned = 0;
    interestForfeited = grossInterest;
  } else if (isMatured) {
    interestEarned = grossInterest;
    interestForfeited = 0;
  } else if (earlyRule === 'partial_interest' && earlyPartialPercent > 0) {
    interestEarned = Math.round((grossInterest * earlyPartialPercent) / 100);
    interestForfeited = Math.max(0, grossInterest - interestEarned);
  } else if (earlyRule === 'forfeit_all' || settingsMap?.terms?.earlyWithdrawalForfeitsInterest !== false) {
    interestEarned = 0;
    interestForfeited = grossInterest;
  } else {
    interestEarned = grossInterest;
    interestForfeited = 0;
  }

  const withdrawalRules = settingsMap?.withdrawalRules || {};
  let fee = 0;
  if (withdrawalRules.feeType === 'flat') {
    fee = Number(withdrawalRules.feeValue || 0);
  } else if (withdrawalRules.feeType === 'percentage') {
    fee = Math.round(((principal + interestEarned) * Number(withdrawalRules.feeValue || 0)) / 100);
  }

  const payable = Math.max(0, principal + interestEarned - fee);

  return {
    principal,
    ratePercent,
    interestEarned,
    interestForfeited,
    fee,
    payable,
    isMatured,
    maturityDate,
    daysRemaining,
    continuity
  };
}

/**
 * Sum collections and visit counts for an agent on a given YYYY-MM-DD date.
 */
export function calculateDailyAgentTotals(agentId, dateStr, collections = []) {
  let totalAmount = 0;
  let count = 0;
  const customers = new Set();

  for (const entry of collections) {
    if (entry.agentId !== agentId || entry.date !== dateStr) continue;
    if (entry.status === 'reversed') continue;
    totalAmount += Number(entry.amount || 0);
    count += 1;
    if (entry.customerId) customers.add(entry.customerId);
  }

  return {
    totalAmount,
    count,
    uniqueCustomers: customers.size
  };
}

/**
 * Evaluate whether a customer qualifies for a Grant based on Grant Policy settings.
 */
export function evaluateGrantEligibility(customer, booklets = [], collections = [], settingsMap = {}, asOfDate = new Date()) {
  const policy = settingsMap?.grantPolicy || { enabled: true, minContinuousMonths: 6 };
  if (!policy.enabled) {
    return {
      eligible: false,
      continuousMonths: 0,
      qualifyingBookletIds: [],
      reasons: ['Grant programme is currently disabled in settings.']
    };
  }
  if (!customer || customer.status !== 'active') {
    return {
      eligible: false,
      continuousMonths: 0,
      qualifyingBookletIds: [],
      reasons: ['Customer account is not active.']
    };
  }

  const customerBooklets = booklets.filter(
    (b) => b.customerId === customer.id && (b.status === 'active' || b.status === 'matured')
  );
  if (customerBooklets.length === 0) {
    return {
      eligible: false,
      continuousMonths: 0,
      qualifyingBookletIds: [],
      reasons: ['No active or matured booklets found.']
    };
  }

  let bestMonths = 0;
  const qualifyingBookletIds = [];
  const minMonths = Number(policy.minContinuousMonths || 6);
  const requireContinuity = policy.requireContinuity !== false;

  for (const booklet of customerBooklets) {
    const cont = calculateContinuity(booklet, collections, settingsMap, asOfDate);
    const activeMonths = booklet.startDate
      ? Number(Math.max(0, dayjs(asOfDate).diff(dayjs(booklet.startDate), 'month', true)).toFixed(1))
      : cont.continuousMonths;
    const effectiveMonths = requireContinuity ? cont.continuousMonths : activeMonths;

    if (effectiveMonths > bestMonths) {
      bestMonths = effectiveMonths;
    }
    if (requireContinuity ? cont.eligibleForGrant : activeMonths >= minMonths) {
      qualifyingBookletIds.push(booklet.id);
    }
  }

  const eligible = qualifyingBookletIds.length > 0;
  const reasons = eligible
    ? [`Qualified with ${bestMonths} ${requireContinuity ? 'continuous ' : ''}months (minimum ${minMonths} months).`]
    : [`Requires ${minMonths} ${requireContinuity ? 'continuous ' : ''}months; highest booklet streak is ${bestMonths} months.`];

  return {
    eligible,
    continuousMonths: bestMonths,
    qualifyingBookletIds,
    reasons
  };
}

/**
 * Calculate an agent's commission from settings (and optional per-agent/per-role override).
 */
export function calculateAgentCommission(agent, agentCollections = [], newCustomersCount = 0, settingsMap = {}) {
  const config = settingsMap?.commission || {};
  const agentOverride = config.agentOverrides?.[agent?.id] || agent?.commissionOverride || null;
  const roleOverride = agent?.roleId ? (config.roleOverrides?.[agent.roleId] || null) : null;
  const activeRule = agentOverride || roleOverride || config;
  const ruleSource = agentOverride ? 'agent_override' : roleOverride ? 'role_override' : 'default';
  const model = activeRule.model || activeRule.defaultModel || 'percentage';

  const validCollections = agentCollections.filter((c) => c.status !== 'reversed');
  const grossCollections = validCollections.reduce((sum, c) => sum + Number(c.amount || 0), 0);
  const activeDays = new Set(validCollections.map((c) => c.date)).size;

  let commissionAmount = 0;
  let breakdown = '';

  if (model === 'percentage') {
    const rate = Number(activeRule.ratePercent ?? config.ratePercent ?? 0);
    commissionAmount = Math.round((grossCollections * rate) / 100);
    breakdown = `${rate}% of gross collections`;
  } else if (model === 'flat_per_day') {
    const flat = Number(activeRule.flatPerDay ?? config.flatPerDay ?? 0);
    commissionAmount = activeDays * flat;
    breakdown = `${activeDays} active days × ${flat}`;
  } else if (model === 'flat_per_customer') {
    const flat = Number(activeRule.flatPerNewCustomer ?? config.flatPerNewCustomer ?? 0);
    commissionAmount = newCustomersCount * flat;
    breakdown = `${newCustomersCount} new customers × ${flat}`;
  } else if (model === 'tiered') {
    const tiers = activeRule.tiers || config.tiers || [];
    const byDate = new Map();
    for (const c of validCollections) {
      byDate.set(c.date, (byDate.get(c.date) || 0) + Number(c.amount || 0));
    }
    let totalTierCommission = 0;
    for (const dayTotal of byDate.values()) {
      const matched = tiers.find((t) => dayTotal >= Number(t.min || 0) && dayTotal <= Number(t.max ?? Infinity))
        || tiers[tiers.length - 1];
      const rate = matched ? Number(matched.ratePercent || 0) : 0;
      totalTierCommission += Math.round((dayTotal * rate) / 100);
    }
    commissionAmount = totalTierCommission;
    breakdown = `Tiered daily rate across ${byDate.size} days`;
  } else if (model === 'salary') {
    commissionAmount = Number(activeRule.salaryAmount ?? config.salaryAmount ?? 0);
    breakdown = 'Fixed salary';
  } else if (model === 'none') {
    commissionAmount = 0;
    breakdown = 'None (no commission)';
  }

  return {
    model,
    ruleSource,
    grossCollections,
    activeDays,
    newCustomersCount,
    commissionAmount,
    breakdown
  };
}
