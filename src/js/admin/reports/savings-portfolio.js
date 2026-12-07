import { formatBookletId, formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const savingsPortfolioReport = {
  id: 'savings_portfolio',
  get label() {
    return `${t('savings') || 'Savings'} portfolio & balances`;
  },
  permission: 'reports.savings_portfolio.view',
  get description() {
    return `Principal balances held across active and matured ${t('booklet', { lower: true, plural: true })}.`;
  },
  filters: { dateRange: false, agent: true, package: true },
  fetch: (params) => reportsService.savingsPortfolio(params),
  buildSummary(totals) {
    return [
      { label: `Active/matured ${t('booklet', { lower: true, plural: true })}`, value: String(totals.activeBooklets || 0) },
      { label: 'Matured', value: String(totals.maturedCount || 0) },
      { label: `Total ${t('savings', { lower: true })} held`, value: formatMoney(totals.totalPrincipal || 0) },
      { label: `Avg per ${t('booklet', { lower: true })}`, value: formatMoney(totals.averageBalance || 0) }
    ];
  },
  columns: [
    { key: 'bookletId', label: 'Booklet ID', format: (v) => formatBookletId(v) },
    { key: 'customerName', label: 'Customer' },
    { key: 'agentName', label: 'Agent' },
    { key: 'packageName', label: 'Package' },
    { key: 'termMonths', label: 'Term', align: 'right', format: (v) => `${v}m`, totalKey: () => '—' },
    { key: 'status', label: 'Status', format: (v) => v ? v.charAt(0).toUpperCase() + v.slice(1) : '—' },
    { key: 'maturityDate', label: 'Maturity', format: (v) => formatDate(v) },
    { key: 'balance', label: 'Balance', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPrincipal', totalFormat: formatMoney }
  ]
};
