import { formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const packageTermReport = {
  id: 'package_term',
  label: 'Collections by package & term',
  permission: 'reports.package_term.view',
  get description() {
    return `Breakdown of gross ${t('collection', { lower: true, plural: true })} across packages and term durations.`;
  },
  filters: { dateRange: true, agent: true, package: true },
  fetch: (params) => reportsService.collectionsByPackageAndTerm(params),
  buildSummary(totals) {
    return [
      { label: 'Package/term combinations', value: String(totals.groups || 0) },
      { label: `Active ${t('booklet', { lower: true, plural: true })}`, value: String(totals.activeBooklets || 0) },
      { label: 'Visits', value: String(totals.visits || 0) },
      { label: 'Total collected', value: formatMoney(totals.totalAmount || 0) }
    ];
  },
  buildChart(rows) {
    if (!rows.length) return null;
    return {
      type: 'bar',
      height: 220,
      data: {
        labels: rows.map((r) => `${r.packageName} (${r.termMonths}m)`),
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
    { key: 'packageName', label: 'Package' },
    { key: 'termLabel', label: 'Term' },
    { key: 'activeBooklets', label: 'Booklets', align: 'right', totalKey: 'activeBooklets' },
    { key: 'visits', label: 'Visits', align: 'right', totalKey: 'visits' },
    { key: 'sharePercent', label: 'Share', align: 'right', format: (v) => `${v}%`, totalKey: () => '100%' },
    { key: 'totalAmount', label: 'Total amount', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalAmount', totalFormat: formatMoney }
  ]
};
