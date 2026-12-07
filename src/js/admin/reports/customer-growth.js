import { reportsService } from '../../services/index.js';

export const customerGrowthReport = {
  id: 'customer_growth',
  label: 'Customer growth',
  permission: 'reports.customer_growth.view',
  description: 'Monthly new customer registrations and cumulative growth across zones.',
  filters: { dateRange: true, agent: true, package: false },
  defaultRange: () => ({ fromDate: '', toDate: '' }),
  fetch: (params) => reportsService.customerGrowth(params),
  buildSummary(totals) {
    return [
      { label: 'Months tracked', value: String(totals.months || 0) },
      { label: 'Total customers', value: String(totals.totalCustomers || 0) },
      { label: 'Active', value: String(totals.activeCustomers || 0) },
      { label: 'Inactive', value: String(totals.inactiveCustomers || 0) }
    ];
  },
  buildChart(rows) {
    if (!rows.length) return null;
    return {
      type: 'line',
      height: 220,
      data: {
        labels: rows.map((r) => r.month),
        datasets: [
          {
            label: 'Cumulative customers',
            data: rows.map((r) => r.cumulativeCustomers)
          }
        ]
      }
    };
  },
  columns: [
    { key: 'month', label: 'Month' },
    { key: 'newCustomers', label: 'New registrations', align: 'right', totalKey: 'totalCustomers' },
    { key: 'activeCustomers', label: 'Active', align: 'right', totalKey: 'activeCustomers' },
    { key: 'inactiveCustomers', label: 'Inactive', align: 'right', totalKey: 'inactiveCustomers' },
    { key: 'cumulativeCustomers', label: 'Cumulative total', align: 'right', totalKey: 'totalCustomers' }
  ]
};
