import { escapeHtml, formatMoney } from '../../core/format.js';
import { t } from '../../core/config.js';
import { reportsService } from '../../services/index.js';

export const agentPerformanceReport = {
  id: 'agent_performance',
  get label() {
    return `${t('agent') || 'Agent'} performance`;
  },
  permission: 'reports.agent_performance.view',
  get description() {
    return `Collected totals, period target attainment and customer visits per ${t('agent', { lower: true })}.`;
  },
  filters: { dateRange: true, agent: true, package: true },
  fetch: (params) => reportsService.agentPerformance(params),
  buildSummary(totals) {
    return [
      { label: `${t('agent') || 'Agent'}s`, value: String(totals.agentCount || 0) },
      { label: 'Visits', value: String(totals.visits || 0) },
      { label: 'Total collected', value: formatMoney(totals.totalCollected || 0) },
      { label: 'Target attainment', value: `${totals.overallProgressPercent || 0}%`, subtext: `Target: ${formatMoney(totals.periodTarget || 0)}` }
    ];
  },
  columns: [
    { key: 'agentName', label: 'Agent' },
    { key: 'zone', label: 'Zone' },
    { key: 'daysActive', label: 'Active days', align: 'right', totalKey: () => '—' },
    { key: 'visits', label: 'Visits', align: 'right', totalKey: 'visits' },
    { key: 'periodTarget', label: 'Period target', align: 'right', format: (v) => formatMoney(v), totalKey: 'periodTarget', totalFormat: formatMoney },
    { key: 'totalCollected', label: 'Collected', align: 'right', format: (v) => formatMoney(v), totalKey: 'totalCollected', totalFormat: formatMoney },
    {
      key: 'targetProgressPercent',
      label: 'Progress',
      align: 'right',
      render(v) {
        const pct = Number(v || 0);
        const clamped = Math.max(0, Math.min(100, pct));
        const wrap = document.createElement('div');
        wrap.className = 'inline-flex items-center gap-2 min-w-[110px] justify-end';
        wrap.innerHTML = `<span class="tabular-nums text-[12px]">${escapeHtml(String(pct))}%</span><div class="progress-track w-16"><div class="progress-fill" style="width:${clamped}%"></div></div>`;
        return wrap;
      },
      totalKey: 'overallProgressPercent',
      totalFormat: (v) => `${v}%`
    }
  ]
};
