import { formatBookletId, formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const withdrawalsReport = {
  id: 'withdrawals',
  label: 'Withdrawals & forfeited interest',
  permission: 'reports.withdrawals.view',
  get description() {
    return `Matured vs early withdrawals, fees charged, and forfeited ${t('interest', { lower: true })}.`;
  },
  filters: { dateRange: true, agent: true, package: true },
  fetch: (params) => reportsService.withdrawalsReport(params),
  buildSummary(totals) {
    return [
      { label: 'Requests', value: String(totals.totalCount || 0), subtext: `${totals.maturedCount || 0} matured · ${totals.earlyCount || 0} early` },
      { label: 'Principal', value: formatMoney(totals.totalPrincipal || 0) },
      { label: `${t('interest') || 'Interest'} paid / forfeited`, value: formatMoney(totals.totalInterestPaid || 0), subtext: `Forfeited: ${formatMoney(totals.totalInterestForfeited || 0)}` },
      { label: 'Net payable', value: formatMoney(totals.totalNetPayable || 0) }
    ];
  },
  columns: [
    { key: 'requestedDate', label: 'Requested', format: (v) => formatDate(v) },
    { key: 'customerName', label: 'Customer' },
    { key: 'bookletId', label: 'Booklet', format: (v) => formatBookletId(v) },
    { key: 'type', label: 'Type', format: (v) => v ? v.charAt(0).toUpperCase() + v.slice(1) : '—' },
    { key: 'status', label: 'Status', format: (v) => v ? v.charAt(0).toUpperCase() + v.slice(1) : '—' },
    { key: 'principal', label: 'Principal', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPrincipal', totalFormat: formatMoney },
    { key: 'interestEarned', label: 'Interest', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalInterestPaid', totalFormat: formatMoney },
    { key: 'interestForfeited', label: 'Forfeited', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalInterestForfeited', totalFormat: formatMoney },
    { key: 'fee', label: 'Fee', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalFees', totalFormat: formatMoney },
    { key: 'netPayable', label: 'Net payable', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalNetPayable', totalFormat: formatMoney }
  ]
};
