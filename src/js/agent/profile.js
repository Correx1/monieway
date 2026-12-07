import { initAgentShell } from './shell.js';
import { getPendingSyncCount, isOfflineMode, setOfflineMode, syncAgentQueue } from './offline.js';
import {
  openModal,
  renderButton,
  renderFormField,
  renderInput,
  renderKvList,
  renderStatCard,
  renderSwitch
} from '../components/index.js';
import { escapeHtml, formatMoney, formatPhone } from '../core/format.js';
import { toast } from '../core/ui.js';
import { agentsService, authService } from '../services/index.js';

let deferredPrompt = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
  });
}

function getInitials(name = '') {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'AG';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

async function initAgentProfilePage() {
  const shell = await initAgentShell({
    pageId: 'profile',
    title: 'Profile & Earnings',
    subtitle: 'Your field agent details, offline sync controls and account security',
    permission: 'agent_app.access'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const [agent, pendingCount] = await Promise.all([
    agentsService.getById(session.userId),
    getPendingSyncCount(session.userId)
  ]);

  const offlineNow = isOfflineMode();

  // 4-Column KPI Stat Strip
  const kpiGrid = document.createElement('div');
  kpiGrid.className = 'grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4';
  kpiGrid.append(
    renderStatCard({
      label: 'Daily target',
      value: formatMoney(agent.dailyTarget),
      subtext: agent.zone || 'Field collection target',
      icon: 'wallet'
    }),
    renderStatCard({
      label: 'Booklet stock',
      value: agent.bookletStock || 0,
      subtext: 'Unused booklets in hand',
      icon: 'book-open'
    }),
    renderStatCard({
      label: 'Pending sync',
      value: pendingCount,
      subtext: pendingCount > 0 ? 'Queued offline entries' : 'All collections synced',
      icon: 'refresh-cw'
    }),
    renderStatCard({
      label: 'Connection',
      value: offlineNow ? 'Offline' : 'Online',
      subtext: offlineNow ? 'Local queueing active' : 'Live sync active',
      icon: 'check-circle-2'
    })
  );

  // Two-column balanced dashboard grid
  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-start';

  const leftCol = document.createElement('div');
  leftCol.className = 'space-y-5';

  const rightCol = document.createElement('div');
  rightCol.className = 'space-y-5';

  // Left: Agent profile & details card
  const infoCard = document.createElement('section');
  infoCard.className = 'card p-5 space-y-4';

  const infoHead = document.createElement('div');
  infoHead.className = 'flex items-start justify-between gap-3 pb-3 border-b border-border';

  const identity = document.createElement('div');
  identity.className = 'flex items-center gap-3 min-w-0';

  const avatar = document.createElement('div');
  avatar.className = 'w-12 h-12 rounded-full border border-emerald-200 bg-emerald-50 text-emerald-700 text-[15px] font-semibold flex items-center justify-center shrink-0 select-none';
  avatar.textContent = getInitials(agent.name);
  avatar.setAttribute('aria-hidden', 'true');

  const idText = document.createElement('div');
  idText.className = 'min-w-0';
  idText.innerHTML = `
    <div class="text-[16px] font-semibold text-text truncate">${escapeHtml(agent.name)}</div>
    <div class="text-[13px] text-text-muted truncate">${escapeHtml(agent.zone || 'Field Agent')}</div>
  `;
  identity.append(avatar, idText);

  const badge = document.createElement('span');
  badge.className = 'mw-badge mw-badge-success';
  badge.innerHTML = '<span class="mw-badge-dot"></span>Active';

  infoHead.append(identity, badge);

  infoCard.append(
    infoHead,
    renderKvList({
      items: [
        { label: 'Phone', value: formatPhone(agent.phone) },
        { label: 'Zone', value: agent.zone || '—' },
        { label: 'Daily target', value: formatMoney(agent.dailyTarget) },
        { label: 'Unused booklets in hand', value: String(agent.bookletStock || 0) }
      ]
    })
  );

  // Left: Account & security card with compact inline buttons
  const actionsCard = document.createElement('section');
  actionsCard.className = 'card p-5 space-y-3';
  actionsCard.innerHTML = `
    <div>
      <div class="section-title">Account &amp; security</div>
      <p class="text-[12px] text-text-muted mt-0.5">Manage your collection PIN or switch demo persona</p>
    </div>
  `;

  const actionRow = document.createElement('div');
  actionRow.className = 'flex flex-wrap items-center gap-2.5 pt-1';
  actionRow.append(
    renderButton({
      label: 'Change PIN',
      variant: 'secondary',
      size: 'sm',
      icon: 'lock',
      onClick: () => openPinModal()
    }),
    renderButton({
      label: 'Switch demo persona',
      variant: 'secondary',
      size: 'sm',
      icon: 'refresh-cw',
      onClick: () => { window.location.href = '/?choose=1'; }
    }),
    renderButton({
      label: 'Log out',
      variant: 'danger',
      size: 'sm',
      icon: 'log-out',
      onClick: async () => {
        await authService.logout();
        window.location.replace('/agent/login.html');
      }
    })
  );
  actionsCard.appendChild(actionRow);

  leftCol.append(infoCard, actionsCard);

  // Right: Connectivity & sync card
  const syncCard = document.createElement('section');
  syncCard.className = 'card p-5 space-y-3';
  syncCard.innerHTML = '<div class="section-title">Connectivity &amp; queue</div>';

  const offlineSw = renderSwitch({
    label: 'Simulate offline mode',
    hint: 'Collections are queued locally when switched on.',
    checked: offlineNow,
    onChange: async (checked) => {
      setOfflineMode(checked);
      await shell.refreshConnectivityUi();
      toast.success(checked ? 'Offline mode enabled' : 'Back online');
    }
  });
  syncCard.appendChild(offlineSw);

  if (pendingCount > 0) {
    const syncFoot = document.createElement('div');
    syncFoot.className = 'pt-2 border-t border-border flex justify-end';
    syncFoot.appendChild(renderButton({
      label: `Sync ${pendingCount} queued ${pendingCount === 1 ? 'entry' : 'entries'}`,
      variant: 'primary',
      size: 'sm',
      icon: 'refresh-cw',
      onClick: async () => {
        try {
          const res = await syncAgentQueue(session.userId);
          toast.success(`Synced ${res.syncedCount} queued entries`);
          window.location.reload();
        } catch (err) {
          toast.error(err?.message || 'Unable to sync queue.');
        }
      }
    }));
    syncCard.appendChild(syncFoot);
  }

  // Right: App Install Prompt card
  const isStandalone = window.matchMedia?.('(display-mode: standalone)').matches || window.navigator?.standalone === true;
  const installCard = document.createElement('section');
  installCard.className = 'card p-5 space-y-3';
  installCard.innerHTML = '<div class="section-title">App installation</div>';

  if (isStandalone) {
    const p = document.createElement('p');
    p.className = 'text-[13px] text-text-muted';
    p.textContent = 'Running in installed app mode (standalone).';
    installCard.appendChild(p);
  } else {
    const p = document.createElement('p');
    p.className = 'text-[13px] text-text-muted';
    p.textContent = deferredPrompt
      ? 'Install this app on your phone home screen for direct QR booklet scanning.'
      : 'To install on iOS Safari: tap Share then Add to Home Screen. On Android/Chrome: open browser menu and tap Install app.';
    installCard.appendChild(p);

    if (deferredPrompt) {
      const installFoot = document.createElement('div');
      installFoot.className = 'pt-2 border-t border-border flex justify-end';
      installFoot.appendChild(renderButton({
        label: 'Install app',
        variant: 'secondary',
        size: 'sm',
        icon: 'download',
        onClick: async () => {
          if (!deferredPrompt) return;
          deferredPrompt.prompt();
          await deferredPrompt.userChoice;
          deferredPrompt = null;
          window.location.reload();
        }
      }));
      installCard.appendChild(installFoot);
    }
  }

  rightCol.append(syncCard, installCard);
  grid.append(leftCol, rightCol);

  function openPinModal() {
    const curPin = renderInput({ type: 'password', placeholder: 'Current PIN', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const nextPin = renderInput({ type: 'password', placeholder: '4-6 digits', attrs: { inputmode: 'numeric', maxlength: '6' } });
    const errEl = document.createElement('p');
    errEl.className = 'field-error hidden';

    const form = document.createElement('form');
    form.className = 'space-y-3';
    form.append(
      renderFormField({ label: 'Current PIN', required: true, control: curPin }),
      renderFormField({ label: 'New PIN', required: true, control: nextPin }),
      errEl
    );

    const modal = openModal({
      title: 'Change Agent PIN',
      size: 'sm',
      content: form,
      footer: [
        renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
        renderButton({
          label: 'Update PIN',
          variant: 'primary',
          size: 'sm',
          onClick: async () => {
            errEl.classList.add('hidden');
            try {
              await authService.changePin({
                entityType: 'agent',
                id: session.userId,
                currentPin: curPin.value,
                newPin: nextPin.value
              });
              modal.close();
              toast.success('PIN updated');
            } catch (err) {
              errEl.textContent = err?.message || 'Unable to change PIN.';
              errEl.classList.remove('hidden');
            }
          }
        })
      ]
    });
  }

  contentEl.append(kpiGrid, grid);
}

export const initPage = initAgentProfilePage;
if (!window.__MW_AGENT_ROUTER__) initAgentProfilePage();
