import { formatBookletId, formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const grantPoolReport = {
  id: 'grant_pool',
  get label() {
    return `${t('grant') || 'Grant'} pool and awards`;
  },
  permission: 'reports.grant_pool.view',
  get description() {
    return `Active ${t('grant', { lower: true })} pool balance, disbursements, and customer application outcomes.`;
  },
  filters: { dateRange: true, agent: true, package: false },
  fetch: (params) => reportsService.grantPoolAndAwards(params),
  buildSummary(totals) {
    return [
      { label: 'Pool set aside', value: formatMoney(totals.poolAmount || 0) },
      { label: 'Disbursed to date', value: formatMoney(totals.disbursedAmount || 0), subtext: `Remaining: ${formatMoney(totals.remainingPool || 0)}` },
      { label: 'Applications', value: String(totals.applicationsCount || 0), subtext: `${totals.approvedCount || 0} approved · ${totals.pendingCount || 0} pending` },
      { label: 'Approved in view', value: formatMoney(totals.totalApproved || 0) }
    ];
  },
  columns: [
    { key: 'createdDate', label: 'Submitted', format: (v) => formatDate(v) },
    { key: 'customerName', label: 'Customer' },
    { key: 'bookletId', label: 'Booklet', format: (v) => formatBookletId(v) },
    { key: 'continuousMonths', label: 'Streak (m)', align: 'right', totalKey: () => '—' },
    { key: 'status', label: 'Status', format: (v) => v ? v.charAt(0).toUpperCase() + v.slice(1) : '—' },
    { key: 'requestedAmount', label: 'Requested', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalRequested', totalFormat: formatMoney },
    { key: 'approvedAmount', label: 'Approved', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalApproved', totalFormat: formatMoney },
    { key: 'purpose', label: 'Purpose' }
  ]
};
