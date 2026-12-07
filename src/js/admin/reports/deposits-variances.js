import { formatDate, formatMoney } from '../../core/format.js';
import { reportsService } from '../../services/index.js';

const STATUS_LABELS = {
  matched: 'Matched',
  shortfall: 'Shortfall',
  excess: 'Excess',
  pending: 'Pending'
};

export const depositsVariancesReport = {
  id: 'deposits_variances',
  label: 'Deposits and variances',
  permission: 'reports.deposits_variances.view',
  description: 'Daily expected totals vs bank deposits recorded and net variance status.',
  filters: { dateRange: true, agent: true, package: false },
  fetch: (params) => reportsService.depositsAndVariances(params),
  buildSummary(totals) {
    return [
      { label: 'Reconciliations', value: String(totals.count || 0), subtext: `${totals.matchedCount || 0} matched · ${totals.shortfallCount || 0} shortfalls` },
      { label: 'Expected total', value: formatMoney(totals.expectedTotal || 0) },
      { label: 'Deposited total', value: formatMoney(totals.depositedTotal || 0) },
      { label: 'Net variance', value: formatMoney(totals.netVariance || 0) }
    ];
  },
  columns: [
    { key: 'date', label: 'Date', format: (v) => formatDate(v) },
    { key: 'agentName', label: 'Agent' },
    { key: 'expectedTotal', label: 'Expected', align: 'right', format: (v) => formatMoney(v), totalKey: 'expectedTotal', totalFormat: formatMoney },
    { key: 'depositedTotal', label: 'Deposited', align: 'right', format: (v) => formatMoney(v), totalKey: 'depositedTotal', totalFormat: formatMoney },
    { key: 'variance', label: 'Variance', align: 'right', format: (v) => formatMoney(v), totalKey: 'netVariance', totalFormat: formatMoney },
    { key: 'status', label: 'Status', format: (v) => STATUS_LABELS[v] || v || '—' },
    { key: 'resolutionNote', label: 'Note', format: (v) => v || '—' }
  ]
};
