import { confirmDialog, renderButton } from '../../components/index.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';

export async function renderDemoResetSettings() {
  const card = document.createElement('section');
  card.className = 'card space-y-4';

  const header = document.createElement('div');
  header.className = 'pb-4 border-b border-border space-y-1';
  header.innerHTML = `
    <h2 class="section-title">Demo data management</h2>
    <p class="text-[13px] text-text-muted">Restore the local mock database to its initial deterministic Nigerian seed state.</p>
  `;

  const body = document.createElement('div');
  body.className = 'border border-border rounded-[var(--radius)] p-4 bg-surface-muted space-y-2 text-[13px] text-text';
  body.innerHTML = `
    <div class="font-medium">What resetting does</div>
    <p class="text-text-muted">All local changes — new customers, collections, deposits, reconciliations, withdrawals, grants, notifications, issues, audit records and settings updates — will be replaced with the fresh seeded dataset.</p>
  `;

  const footer = document.createElement('div');
  footer.className = 'flex justify-end';
  footer.appendChild(renderButton({
    label: 'Reset demo data',
    variant: 'danger',
    size: 'sm',
    onClick: async () => {
      const ok = await confirmDialog({
        title: 'Reset demo database?',
        message: 'This clears all changes saved in local storage and restores the default MonieWay demo dataset.',
        confirmLabel: 'Reset demo data',
        danger: true
      });
      if (!ok) return;
      await settingsService.resetDemoData();
      toast.success('Demo data restored. Reloading...');
      setTimeout(() => window.location.reload(), 400);
    }
  }));

  card.append(header, body, footer);
  return card;
}
