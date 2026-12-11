import dayjs from 'dayjs';
import { getAll } from '../db/db.js';
import { calculateAgentCommission, calculateBookletInterest } from './calculations.js';
import { delay, getSettingsMap } from './service-utils.js';

function getLookups(settingsMap) {
  const packages = settingsMap.packages || [];
  const terms = settingsMap.terms?.items || [];
  return {
    agents: new Map(getAll('agents').map((a) => [a.id, a])),
    customers: new Map(getAll('customers').map((c) => [c.id, c])),
    booklets: new Map(getAll('booklets').map((b) => [b.id, b])),
    packages: new Map(packages.map((p) => [p.id, p])),
    terms: new Map(terms.map((t) => [Number(t.months), t])),
    grants: new Map(getAll('grants').map((g) => [g.id, g]))
  };
}

function filterCollections({ fromDate = '', toDate = '', agentId = '', packageId = '' }, bookletsMap) {
  return getAll('collections').filter((c) => {
    if (c.status === 'reversed') return false;
    if (fromDate && c.date < fromDate) return false;
    if (toDate && c.date > toDate) return false;
    if (agentId && c.agentId !== agentId) return false;
    if (packageId) {
      const b = bookletsMap.get(c.bookletId);
      if (!b || b.packageId !== packageId) return false;
    }
    return true;
  });
}

export const reportsService = {
  /**
   * 1. Daily collection summary.
   */
  async dailyCollectionSummary({ fromDate = '', toDate = '', agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const cols = filterCollections({ fromDate, toDate, agentId, packageId }, lookups.booklets);

    const byDate = new Map();
    for (const c of cols) {
      const curr = byDate.get(c.date) || {
        date: c.date,
        totalAmount: 0,
        visits: 0,
        count: 0,
        agentIds: new Set()
      };
      curr.totalAmount += Number(c.amount || 0);
      curr.visits += 1;
      curr.count += 1;
      if (c.agentId) curr.agentIds.add(c.agentId);
      byDate.set(c.date, curr);
    }

    const rows = Array.from(byDate.values())
      .map((r) => ({
        date: r.date,
        visits: r.visits,
        count: r.count,
        activeAgents: r.agentIds.size,
        totalAmount: r.totalAmount,
        averageCollection: r.visits > 0 ? Math.round(r.totalAmount / r.visits) : 0
      }))
      .sort((a, b) => a.date.localeCompare(b.date));

    const totalAmount = rows.reduce((s, r) => s + r.totalAmount, 0);
    const totalVisits = rows.reduce((s, r) => s + r.visits, 0);
    const days = rows.length;

    return {
      rows,
      totals: {
        days,
        visits: totalVisits,
        totalAmount,
        averagePerDay: days > 0 ? Math.round(totalAmount / days) : 0,
        averageCollection: totalVisits > 0 ? Math.round(totalAmount / totalVisits) : 0
      }
    };
  },

  /**
   * 2. Agent performance across the selected window.
   */
  async agentPerformance({ fromDate = '', toDate = '', agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const agents = getAll('agents').filter((a) => (!agentId || a.id === agentId));
    const cols = filterCollections({ fromDate, toDate, agentId, packageId }, lookups.booklets);

    const daysInRange = fromDate && toDate
      ? Math.max(1, dayjs(toDate).diff(dayjs(fromDate), 'day') + 1)
      : Math.max(1, new Set(cols.map((c) => c.date)).size || 1);

    const rows = agents.map((agent) => {
      const agentCols = cols.filter((c) => c.agentId === agent.id);
      const totalCollected = agentCols.reduce((s, c) => s + Number(c.amount || 0), 0);
      const daysActive = new Set(agentCols.map((c) => c.date)).size;
      const dailyTarget = Number(agent.dailyTarget || 0);
      const periodTarget = dailyTarget * (fromDate && toDate ? daysInRange : Math.max(1, daysActive));
      const targetProgressPercent = periodTarget > 0 ? Math.round((totalCollected / periodTarget) * 100) : 0;

      return {
        agentId: agent.id,
        agentName: agent.name,
        zone: agent.zone,
        status: agent.status,
        dailyTarget,
        periodTarget,
        daysActive,
        visits: agentCols.length,
        totalCollected,
        targetProgressPercent
      };
    });

    const totalCollected = rows.reduce((s, r) => s + r.totalCollected, 0);
    const visits = rows.reduce((s, r) => s + r.visits, 0);
    const periodTarget = rows.reduce((s, r) => s + r.periodTarget, 0);

    return {
      rows,
      totals: {
        agentCount: rows.length,
        visits,
        totalCollected,
        periodTarget,
        overallProgressPercent: periodTarget > 0 ? Math.round((totalCollected / periodTarget) * 100) : 0
      }
    };
  },

  /**
   * 3. Collections by package and term.
   */
  async collectionsByPackageAndTerm({ fromDate = '', toDate = '', agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const cols = filterCollections({ fromDate, toDate, agentId, packageId }, lookups.booklets);

    const grouped = new Map();
    for (const c of cols) {
      const b = lookups.booklets.get(c.bookletId);
      if (!b) continue;
      const key = `${b.packageId}|${b.termMonths}`;
      const pkg = lookups.packages.get(b.packageId);
      const term = lookups.terms.get(Number(b.termMonths));
      const row = grouped.get(key) || {
        packageId: b.packageId,
        packageName: pkg?.name || b.packageId,
        termMonths: Number(b.termMonths || 0),
        termLabel: term?.label || `${b.termMonths} months`,
        bookletIds: new Set(),
        totalAmount: 0,
        visits: 0
      };
      row.bookletIds.add(b.id);
      row.totalAmount += Number(c.amount || 0);
      row.visits += 1;
      grouped.set(key, row);
    }

    const totalAmountAll = Array.from(grouped.values()).reduce((s, r) => s + r.totalAmount, 0);
    const rows = Array.from(grouped.values())
      .map((r) => ({
        packageId: r.packageId,
        packageName: r.packageName,
        termMonths: r.termMonths,
        termLabel: r.termLabel,
        activeBooklets: r.bookletIds.size,
        visits: r.visits,
        totalAmount: r.totalAmount,
        sharePercent: totalAmountAll > 0 ? Math.round((r.totalAmount / totalAmountAll) * 100) : 0
      }))
      .sort((a, b) => a.packageName.localeCompare(b.packageName) || a.termMonths - b.termMonths);

    const totalVisits = rows.reduce((s, r) => s + r.visits, 0);
    const totalBooklets = rows.reduce((s, r) => s + r.activeBooklets, 0);

    return {
      rows,
      totals: {
        groups: rows.length,
        activeBooklets: totalBooklets,
        visits: totalVisits,
        totalAmount: totalAmountAll
      }
    };
  },

  /**
   * 4. Deposits and variances (reconciliation ledger).
   */
  async depositsAndVariances({ fromDate = '', toDate = '', agentId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);

    const rows = getAll('reconciliations')
      .filter((r) => {
        if (fromDate && r.date < fromDate) return false;
        if (toDate && r.date > toDate) return false;
        if (agentId && r.agentId !== agentId) return false;
        return true;
      })
      .map((r) => ({
        id: r.id,
        date: r.date,
        agentId: r.agentId,
        agentName: lookups.agents.get(r.agentId)?.name || r.agentId,
        expectedTotal: Number(r.expectedTotal || 0),
        depositedTotal: Number(r.depositedTotal || 0),
        variance: Number(r.variance || 0),
        status: r.status,
        resolutionNote: r.resolutionNote || ''
      }))
      .sort((a, b) => b.date.localeCompare(a.date) || a.agentName.localeCompare(b.agentName));

    const expectedTotal = rows.reduce((s, r) => s + r.expectedTotal, 0);
    const depositedTotal = rows.reduce((s, r) => s + r.depositedTotal, 0);
    const netVariance = rows.reduce((s, r) => s + r.variance, 0);

    return {
      rows,
      totals: {
        count: rows.length,
        matchedCount: rows.filter((r) => r.status === 'matched').length,
        shortfallCount: rows.filter((r) => r.status === 'shortfall').length,
        excessCount: rows.filter((r) => r.status === 'excess').length,
        pendingCount: rows.filter((r) => r.status === 'pending').length,
        expectedTotal,
        depositedTotal,
        netVariance
      }
    };
  },

  /**
   * 5. Savings portfolio and balances.
   */
  async savingsPortfolio({ agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const pkgDefs = settingsMap.packages || [];
    const termDefs = settingsMap.terms?.items || [];

    const booklets = getAll('booklets').filter((b) => {
      if (b.status !== 'active' && b.status !== 'matured') return false;
      if (agentId && b.assignedAgentId !== agentId) return false;
      if (packageId && b.packageId !== packageId) return false;
      return true;
    });

    const totalPrincipal = booklets.reduce((s, b) => s + Number(b.balance || 0), 0);

    const byPackageMap = new Map(
      pkgDefs.map((p) => [p.id, { packageId: p.id, packageName: p.name, count: 0, totalBalance: 0 }])
    );
    const byTermMap = new Map(
      termDefs.map((t) => [Number(t.months), { termMonths: Number(t.months), label: t.label, count: 0, totalBalance: 0 }])
    );

    const rows = booklets
      .map((b) => {
        const pkg = lookups.packages.get(b.packageId);
        const cus = lookups.customers.get(b.customerId);
        const agt = lookups.agents.get(b.assignedAgentId);

        const pkgRow = byPackageMap.get(b.packageId) || {
          packageId: b.packageId,
          packageName: pkg?.name || b.packageId || 'Other',
          count: 0,
          totalBalance: 0
        };
        pkgRow.count += 1;
        pkgRow.totalBalance += Number(b.balance || 0);
        byPackageMap.set(b.packageId, pkgRow);

        const months = Number(b.termMonths || 0);
        const termRow = byTermMap.get(months) || {
          termMonths: months,
          label: `${months} months`,
          count: 0,
          totalBalance: 0
        };
        termRow.count += 1;
        termRow.totalBalance += Number(b.balance || 0);
        byTermMap.set(months, termRow);

        return {
          bookletId: b.id,
          customerId: b.customerId,
          customerName: cus?.name || '—',
          agentId: b.assignedAgentId,
          agentName: agt?.name || '—',
          packageId: b.packageId,
          packageName: pkg?.name || b.packageId,
          termMonths: months,
          status: b.status,
          dailyAmount: Number(b.dailyAmount || 0),
          balance: Number(b.balance || 0),
          startDate: b.startDate || '',
          maturityDate: b.maturityDate || ''
        };
      })
      .sort((a, b) => b.balance - a.balance);

    const today = dayjs().startOf('day');
    const horizon = today.add(30, 'day');
    const upcomingItems = booklets
      .filter((b) => {
        if (b.status !== 'active' || !b.maturityDate) return false;
        const mat = dayjs(b.maturityDate);
        return !mat.isBefore(today) && !mat.isAfter(horizon);
      })
      .sort((a, b) => String(a.maturityDate).localeCompare(String(b.maturityDate)));

    const byPackage = Array.from(byPackageMap.values());
    const byTerm = Array.from(byTermMap.values()).sort((a, b) => a.termMonths - b.termMonths);
    const upcomingMaturities = {
      count: upcomingItems.length,
      totalPrincipal: upcomingItems.reduce((s, b) => s + Number(b.balance || 0), 0),
      items: upcomingItems
    };

    const maturedCount = booklets.filter((b) => b.status === 'matured').length;

    return {
      rows,
      totals: {
        activeBooklets: booklets.length,
        maturedCount,
        totalPrincipal,
        averageBalance: booklets.length > 0 ? Math.round(totalPrincipal / booklets.length) : 0
      },
      meta: { byPackage, byTerm, upcomingMaturities },
      // Preserved top-level fields for dashboard.js compatibility
      activeBooklets: booklets.length,
      totalPrincipal,
      byPackage,
      byTerm,
      upcomingMaturities
    };
  },

  /**
   * 6. Upcoming maturities within date window (defaults to next 30 days).
   */
  async upcomingMaturities({ fromDate = '', toDate = '', agentId = '', packageId = '', withinDays = 30 } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const collections = getAll('collections');

    const startWindow = fromDate || dayjs().startOf('day').format('YYYY-MM-DD');
    const endWindow = toDate || dayjs(startWindow).add(withinDays, 'day').format('YYYY-MM-DD');

    const rows = getAll('booklets')
      .filter((b) => {
        if (b.status !== 'active' || !b.maturityDate) return false;
        if (b.maturityDate < startWindow || b.maturityDate > endWindow) return false;
        if (agentId && b.assignedAgentId !== agentId) return false;
        if (packageId && b.packageId !== packageId) return false;
        return true;
      })
      .map((b) => {
        const calc = calculateBookletInterest(b, collections, settingsMap, b.maturityDate);
        const pkg = lookups.packages.get(b.packageId);
        const cus = lookups.customers.get(b.customerId);
        const agt = lookups.agents.get(b.assignedAgentId);
        return {
          bookletId: b.id,
          customerId: b.customerId,
          customerName: cus?.name || '—',
          agentId: b.assignedAgentId,
          agentName: agt?.name || '—',
          packageId: b.packageId,
          packageName: pkg?.name || b.packageId,
          termMonths: Number(b.termMonths || 0),
          maturityDate: b.maturityDate,
          principal: Number(b.balance || 0),
          projectedInterest: calc.interestEarned,
          projectedPayable: Number(b.balance || 0) + calc.interestEarned
        };
      })
      .sort((a, b) => a.maturityDate.localeCompare(b.maturityDate));

    return {
      rows,
      totals: {
        bookletCount: rows.length,
        totalPrincipal: rows.reduce((s, r) => s + r.principal, 0),
        totalInterest: rows.reduce((s, r) => s + r.projectedInterest, 0),
        totalPayable: rows.reduce((s, r) => s + r.projectedPayable, 0)
      }
    };
  },

  /**
   * 7. Interest liability estimate across active and matured booklets.
   */
  async interestLiabilityEstimate({ agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const collections = getAll('collections');

    const booklets = getAll('booklets').filter((b) => {
      if (b.status !== 'active' && b.status !== 'matured') return false;
      if (agentId && b.assignedAgentId !== agentId) return false;
      if (packageId && b.packageId !== packageId) return false;
      return true;
    });

    const rows = booklets.map((b) => {
      const calc = calculateBookletInterest(b, collections, settingsMap, b.maturityDate || new Date());
      const pkg = lookups.packages.get(b.packageId);
      const cus = lookups.customers.get(b.customerId);
      const agt = lookups.agents.get(b.assignedAgentId);
      const principal = Number(b.balance || 0);
      return {
        bookletId: b.id,
        customerId: b.customerId,
        customerName: cus?.name || '—',
        agentName: agt?.name || '—',
        packageName: pkg?.name || b.packageId,
        termMonths: Number(b.termMonths || 0),
        ratePercent: calc.ratePercent,
        principal,
        estimatedInterest: calc.interestEarned,
        totalPayable: principal + calc.interestEarned,
        continuityBroken: Boolean(calc.continuity?.isBroken),
        maturityDate: b.maturityDate || ''
      };
    }).sort((a, b) => b.estimatedInterest - a.estimatedInterest);

    const totalPrincipal = rows.reduce((s, r) => s + r.principal, 0);
    const estimatedLiability = rows.reduce((s, r) => s + r.estimatedInterest, 0);

    return {
      rows,
      totals: {
        bookletCount: rows.length,
        totalPrincipal,
        estimatedLiability,
        totalPayable: totalPrincipal + estimatedLiability
      },
      // Legacy top-level compatibility for dashboard.js
      bookletCount: rows.length,
      estimatedLiability
    };
  },

  /**
   * 8. Withdrawals (matured vs early, forfeited interest).
   */
  async withdrawalsReport({ fromDate = '', toDate = '', agentId = '', packageId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);

    const rows = getAll('withdrawals')
      .map((w) => {
        const b = lookups.booklets.get(w.bookletId);
        const cus = lookups.customers.get(w.customerId);
        const agt = b ? lookups.agents.get(b.assignedAgentId) : lookups.agents.get(cus?.agentId);
        const pkg = b ? lookups.packages.get(b.packageId) : null;
        const reqDate = String(w.requestedAt || '').slice(0, 10);
        return {
          id: w.id,
          requestedDate: reqDate,
          requestedAt: w.requestedAt,
          customerId: w.customerId,
          customerName: cus?.name || '—',
          bookletId: w.bookletId,
          agentId: b?.assignedAgentId || cus?.agentId || '',
          agentName: agt?.name || '—',
          packageId: b?.packageId || '',
          packageName: pkg?.name || b?.packageId || '—',
          type: w.type,
          status: w.status,
          principal: Number(w.principal || 0),
          interestEarned: Number(w.interestEarned || 0),
          interestForfeited: Number(w.interestForfeited || 0),
          fee: Number(w.fee || 0),
          netPayable: Number(w.netPayable || 0)
        };
      })
      .filter((r) => {
        if (fromDate && r.requestedDate < fromDate) return false;
        if (toDate && r.requestedDate > toDate) return false;
        if (agentId && r.agentId !== agentId) return false;
        if (packageId && r.packageId !== packageId) return false;
        return true;
      })
      .sort((a, b) => String(b.requestedAt || '').localeCompare(String(a.requestedAt || '')));

    return {
      rows,
      totals: {
        totalCount: rows.length,
        maturedCount: rows.filter((r) => r.type === 'matured').length,
        earlyCount: rows.filter((r) => r.type === 'early').length,
        paidCount: rows.filter((r) => r.status === 'paid').length,
        totalPrincipal: rows.reduce((s, r) => s + r.principal, 0),
        totalInterestPaid: rows.reduce((s, r) => s + r.interestEarned, 0),
        totalInterestForfeited: rows.reduce((s, r) => s + r.interestForfeited, 0),
        totalFees: rows.reduce((s, r) => s + r.fee, 0),
        totalNetPayable: rows.reduce((s, r) => s + r.netPayable, 0)
      }
    };
  },

  /**
   * 9. Commission statement per agent.
   */
  async commissionStatement({ fromDate = '', toDate = '', agentId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const agents = getAll('agents').filter((a) => (!agentId || a.id === agentId));
    const cols = getAll('collections').filter((c) => {
      if (c.status === 'reversed') return false;
      if (fromDate && c.date < fromDate) return false;
      if (toDate && c.date > toDate) return false;
      return true;
    });
    const customers = getAll('customers').filter((c) => {
      if (fromDate && c.createdAt < fromDate) return false;
      if (toDate && c.createdAt > toDate) return false;
      return true;
    });

    const rows = agents.map((agent) => {
      const agentCols = cols.filter((c) => c.agentId === agent.id);
      const newCus = customers.filter((c) => c.agentId === agent.id).length;
      const calc = calculateAgentCommission(agent, agentCols, newCus, settingsMap);
      return {
        agentId: agent.id,
        agentName: agent.name,
        zone: agent.zone,
        visits: agentCols.length,
        totalCollected: calc.grossCollections,
        newCustomers: calc.newCustomersCount,
        ...calc
      };
    });

    return {
      rows,
      totals: {
        agentCount: rows.length,
        visits: rows.reduce((s, r) => s + r.visits, 0),
        totalCollected: rows.reduce((s, r) => s + Number(r.totalCollected || 0), 0),
        newCustomers: rows.reduce((s, r) => s + Number(r.newCustomers || 0), 0),
        totalCommission: rows.reduce((s, r) => s + Number(r.commissionAmount || 0), 0)
      }
    };
  },

  /**
   * 10. Grant pool and awards.
   */
  async grantPoolAndAwards({ fromDate = '', toDate = '', agentId = '' } = {}) {
    await delay();
    const settingsMap = getSettingsMap();
    const lookups = getLookups(settingsMap);
    const grants = getAll('grants');
    const activeGrant = grants.find((g) => g.status === 'active') || grants[0] || {
      poolAmount: 0,
      disbursedAmount: 0
    };

    const rows = getAll('grantApplications')
      .map((app) => {
        const cus = lookups.customers.get(app.customerId);
        const agt = lookups.agents.get(cus?.agentId);
        const grant = lookups.grants.get(app.grantId);
        const createdDate = String(app.createdAt || '').slice(0, 10);
        return {
          id: app.id,
          createdDate,
          createdAt: app.createdAt,
          cycleLabel: grant?.cycleLabel || app.grantId,
          customerId: app.customerId,
          customerName: cus?.name || '—',
          agentId: cus?.agentId || '',
          agentName: agt?.name || '—',
          bookletId: app.bookletId || '—',
          continuousMonths: Number(app.continuousMonths || 0),
          requestedAmount: Number(app.requestedAmount || 0),
          approvedAmount: Number(app.approvedAmount || 0),
          status: app.status,
          purpose: app.purpose || ''
        };
      })
      .filter((r) => {
        if (fromDate && r.createdDate < fromDate) return false;
        if (toDate && r.createdDate > toDate) return false;
        if (agentId && r.agentId !== agentId) return false;
        return true;
      })
      .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));

    const poolAmount = Number(activeGrant.poolAmount || 0);
    const disbursedAmount = Number(activeGrant.disbursedAmount || 0);

    return {
      rows,
      totals: {
        poolAmount,
        disbursedAmount,
        remainingPool: Math.max(0, poolAmount - disbursedAmount),
        applicationsCount: rows.length,
        approvedCount: rows.filter((r) => r.status === 'approved' || r.status === 'disbursed').length,
        pendingCount: rows.filter((r) => ['pending', 'screening', 'committee_review'].includes(r.status)).length,
        totalRequested: rows.reduce((s, r) => s + r.requestedAmount, 0),
        totalApproved: rows.reduce((s, r) => s + r.approvedAmount, 0)
      },
      meta: { grants }
    };
  },

  /**
   * 11. Customer growth over time.
   */
  async customerGrowth({ fromDate = '', toDate = '', agentId = '' } = {}) {
    await delay();
    const customers = getAll('customers').filter((c) => {
      if (agentId && c.agentId !== agentId) return false;
      if (fromDate && c.createdAt < fromDate) return false;
      if (toDate && c.createdAt > toDate) return false;
      return true;
    });

    const byMonth = new Map();
    for (const c of customers) {
      const month = String(c.createdAt || '').slice(0, 7);
      if (!month) continue;
      const entry = byMonth.get(month) || { month, newCustomers: 0, activeCustomers: 0, inactiveCustomers: 0 };
      entry.newCustomers += 1;
      if (c.status === 'active') entry.activeCustomers += 1;
      else entry.inactiveCustomers += 1;
      byMonth.set(month, entry);
    }

    let runningTotal = 0;
    const rows = Array.from(byMonth.values())
      .sort((a, b) => a.month.localeCompare(b.month))
      .map((r) => {
        runningTotal += r.newCustomers;
        return {
          ...r,
          cumulativeCustomers: runningTotal
        };
      });

    return {
      rows,
      totals: {
        months: rows.length,
        totalCustomers: customers.length,
        activeCustomers: customers.filter((c) => c.status === 'active').length,
        inactiveCustomers: customers.filter((c) => c.status !== 'active').length
      }
    };
  }
};
