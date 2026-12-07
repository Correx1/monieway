import { formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const dailyCollectionsReport = {
  id: 'daily_collections',
  label: 'Daily collection summary',
  permission: 'reports.daily_collections.view',
  get description() {
    return `Daily gross ${t('collection', { lower: true, plural: true })} totals, visit counts and active ${t('agent', { lower: true, plural: true })}.`;
  },
  filters: { dateRange: true, agent: true, package: true },
  fetch: (params) => reportsService.dailyCollectionSummary(params),
  buildSummary(totals) {
    return [
      { label: 'Days with activity', value: String(totals.days || 0) },
      { label: 'Total visits', value: String(totals.visits || 0) },
      { label: 'Total collected', value: formatMoney(totals.totalAmount || 0) },
      { label: 'Daily average', value: formatMoney(totals.averagePerDay || 0) }
    ];
  },
  buildChart(rows) {
    if (!rows.length) return null;
    return {
      type: 'line',
      height: 230,
      data: {
        labels: rows.map((r) => formatDate(r.date, 'DD MMM')),
        datasets: [
          {
            label: `${t('collection') || 'Collection'}s (NGN)`,
            data: rows.map((r) => r.totalAmount)
          }
        ]
      }
    };
  },
  columns: [
    { key: 'date', label: 'Date', format: (v) => formatDate(v) },
    { key: 'activeAgents', label: 'Active agents', align: 'right', totalKey: () => '—' },
    { key: 'visits', label: 'Visits', align: 'right', totalKey: 'visits' },
    { key: 'averageCollection', label: 'Avg per visit', align: 'right', format: (v) => formatMoney(v), totalKey: 'averageCollection', totalFormat: formatMoney },
    { key: 'totalAmount', label: 'Total collected', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalAmount', totalFormat: formatMoney }
  ]
};
