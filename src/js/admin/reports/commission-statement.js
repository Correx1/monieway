import { formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const commissionStatementReport = {
  id: 'commission_statement',
  get label() {
    return `Commission statement per ${t('agent', { lower: true })}`;
  },
  permission: 'reports.commission_statement.view',
  get description() {
    return `Calculated ${t('agent', { lower: true })} commission based on active commission rules and overrides in Settings.`;
  },
  filters: { dateRange: true, agent: true, package: false },
  fetch: (params) => reportsService.commissionStatement(params),
  buildSummary(totals) {
    return [
      { label: `${t('agent') || 'Agent'}s`, value: String(totals.agentCount || 0) },
      { label: 'Total collected', value: formatMoney(totals.totalCollected || 0) },
      { label: 'New customers', value: String(totals.newCustomers || 0) },
      { label: 'Total commission', value: formatMoney(totals.totalCommission || 0) }
    ];
  },
  columns: [
    { key: 'agentName', label: 'Agent' },
    { key: 'zone', label: 'Zone' },
    { key: 'model', label: 'Model', format: (v) => v ? v.replace(/_/g, ' ') : '—' },
    { key: 'visits', label: 'Visits', align: 'right', totalKey: 'visits' },
    { key: 'newCustomers', label: 'New customers', align: 'right', totalKey: 'newCustomers' },
    { key: 'totalCollected', label: 'Collected', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalCollected', totalFormat: formatMoney },
    { key: 'commissionAmount', label: 'Commission due', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalCommission', totalFormat: formatMoney }
  ]
};
