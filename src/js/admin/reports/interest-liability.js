import { formatBookletId, formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const interestLiabilityReport = {
  id: 'interest_liability',
  get label() {
    return `${t('interest') || 'Interest'} liability estimate`;
  },
  permission: 'reports.interest_liability.view',
  get description() {
    return `Projected ${t('interest', { lower: true })} obligation across active and matured ${t('booklet', { lower: true, plural: true })} assuming continuity holds.`;
  },
  filters: { dateRange: false, agent: true, package: true },
  fetch: (params) => reportsService.interestLiabilityEstimate(params),
  buildSummary(totals) {
    return [
      { label: `${t('booklet') || 'Booklet'}s evaluated`, value: String(totals.bookletCount || 0) },
      { label: 'Current principal', value: formatMoney(totals.totalPrincipal || 0) },
      { label: `Estimated ${t('interest', { lower: true })}`, value: formatMoney(totals.estimatedLiability || 0) },
      { label: 'Total maturity liability', value: formatMoney(totals.totalPayable || 0) }
    ];
  },
  columns: [
    { key: 'bookletId', label: 'Booklet ID', format: (v) => formatBookletId(v) },
    { key: 'customerName', label: 'Customer' },
    { key: 'packageName', label: 'Package' },
    { key: 'termMonths', label: 'Term', align: 'right', format: (v) => `${v}m`, totalKey: () => '—' },
    { key: 'ratePercent', label: 'Rate', align: 'right', format: (v) => `${v}%`, totalKey: () => '—' },
    { key: 'maturityDate', label: 'Maturity', format: (v) => formatDate(v) },
    { key: 'principal', label: 'Principal', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPrincipal', totalFormat: formatMoney },
    { key: 'estimatedInterest', label: 'Estimated interest', align: 'right', format: (v) => formatMoney(v), totalKey: 'estimatedLiability', totalFormat: formatMoney },
    { key: 'totalPayable', label: 'Total liability', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPayable', totalFormat: formatMoney }
  ]
};
