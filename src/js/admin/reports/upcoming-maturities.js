import dayjs from 'dayjs';
import { formatBookletId, formatDate, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const upcomingMaturitiesReport = {
  id: 'upcoming_maturities',
  label: 'Upcoming maturities',
  permission: 'reports.upcoming_maturities.view',
  get description() {
    return `Active ${t('booklet', { lower: true, plural: true })} reaching maturity within the selected window and projected ${t('interest', { lower: true })} payable.`;
  },
  filters: { dateRange: true, agent: true, package: true },
  defaultRange: () => ({
    fromDate: dayjs().format('YYYY-MM-DD'),
    toDate: dayjs().add(30, 'day').format('YYYY-MM-DD')
  }),
  fetch: (params) => reportsService.upcomingMaturities(params),
  buildSummary(totals) {
    return [
      { label: `Maturing ${t('booklet', { lower: true, plural: true })}`, value: String(totals.bookletCount || 0) },
      { label: 'Principal due', value: formatMoney(totals.totalPrincipal || 0) },
      { label: `Projected ${t('interest', { lower: true })}`, value: formatMoney(totals.totalInterest || 0) },
      { label: 'Total payout due', value: formatMoney(totals.totalPayable || 0) }
    ];
  },
  columns: [
    { key: 'maturityDate', label: 'Maturity date', format: (v) => formatDate(v) },
    { key: 'bookletId', label: 'Booklet ID', format: (v) => formatBookletId(v) },
    { key: 'customerName', label: 'Customer' },
    { key: 'agentName', label: 'Agent' },
    { key: 'packageName', label: 'Package' },
    { key: 'principal', label: 'Principal', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPrincipal', totalFormat: formatMoney },
    { key: 'projectedInterest', label: 'Projected interest', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalInterest', totalFormat: formatMoney },
    { key: 'projectedPayable', label: 'Total payable', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalPayable', totalFormat: formatMoney }
  ]
};
