import { initAgentShell, navigateAgent } from './shell.js';
import { renderButton, renderEmptyState, renderErrorState, renderInput, renderSkeleton } from '../components/index.js';
import { escapeHtml, formatBookletId, formatMoney, formatPhone } from '../core/format.js';
import { can } from '../core/rbac.js';
import { bookletsService, customersService } from '../services/index.js';

async function initAgentCustomersPage() {
  const params = new URLSearchParams(window.location.search);
  if (params.get('new') === '1') {
    const bId = params.get('bookletId');
    navigateAgent(`/agent/onboard.html${bId ? `?bookletId=${encodeURIComponent(bId)}` : ''}`, { pushState: false });
    return;
  }

  const shell = await initAgentShell({
    pageId: 'customers',
    title: 'Customers',
    permission: 'customers.view'
  });
  if (!shell) return;

  const { contentEl, session } = shell;

  const topRow = document.createElement('div');
  topRow.className = 'flex flex-col sm:flex-row gap-2.5';

  const searchInput = renderInput({
    type: 'search',
    placeholder: 'Search your customers by name or phone...'
  });
  searchInput.classList.add('min-h-[44px]', 'flex-1');
  topRow.appendChild(searchInput);

  if (can('agent_app.onboard', session)) {
    topRow.appendChild(renderButton({
      label: 'New customer',
      variant: 'primary',
      icon: 'plus',
      className: 'min-h-[44px] shrink-0',
      onClick: () => { navigateAgent('/agent/onboard.html'); }
    }));
  }

  const listHost = document.createElement('div');
  contentEl.append(topRow, listHost);

  let customers = [];
  let bookletsByCustomer = new Map();

  async function loadAll() {
    listHost.replaceChildren(renderSkeleton({ variant: 'lines', rows: 5 }));
    try {
      const [cusRes, bklRes] = await Promise.all([
        customersService.list({ filters: { agentId: session.userId }, pageSize: 200 }),
        bookletsService.list({ filters: { assignedAgentId: session.userId, status: 'active' }, pageSize: 300 })
      ]);
      customers = cusRes.items || [];
      bookletsByCustomer = new Map();
      for (const b of (bklRes.items || [])) {
        if (!bookletsByCustomer.has(b.customerId)) {
          bookletsByCustomer.set(b.customerId, []);
        }
        bookletsByCustomer.get(b.customerId).push(b);
      }
      renderList();
    } catch (err) {
      listHost.replaceChildren(renderErrorState({
        title: 'Unable to load customers',
        message: err?.message || 'An unexpected error occurred.',
        onRetry: loadAll
      }));
    }
  }

  function renderList() {
    const q = searchInput.value.trim().toLowerCase();
    const filtered = q
      ? customers.filter((c) =>
          c.name.toLowerCase().includes(q) || String(c.phone || '').includes(q)
        )
      : customers;

    if (filtered.length === 0) {
      listHost.replaceChildren(renderEmptyState({
        message: 'No matching customers assigned to you.'
      }));
      return;
    }

    const card = document.createElement('div');
    card.className = 'card p-0 divide-y divide-border overflow-hidden';

    for (const cus of filtered.slice(0, 60)) {
      const activeBooklets = bookletsByCustomer.get(cus.id) || [];
      const primary = activeBooklets[0];

      const row = document.createElement('div');
      row.className = 'p-3.5 flex items-center justify-between gap-3 hover:bg-surface-muted transition-colors';

      const infoLink = document.createElement('a');
      infoLink.href = `/agent/customer-detail.html?id=${encodeURIComponent(cus.id)}`;
      infoLink.className = 'min-w-0 flex-1 space-y-0.5 block';
      infoLink.innerHTML = `
        <div class="text-[14px] font-medium text-text truncate">${escapeHtml(cus.name)}</div>
        <div class="text-[12px] text-text-muted">${escapeHtml(formatPhone(cus.phone))} · ${activeBooklets.length} active booklet${activeBooklets.length === 1 ? '' : 's'}</div>
      `;

      const right = document.createElement('div');
      right.className = 'text-right shrink-0';
      if (primary && can('collections.create', session)) {
        const link = document.createElement('a');
        link.href = `/agent/collect.html?bookletId=${encodeURIComponent(primary.id)}`;
        link.className = 'btn btn-secondary btn-sm min-h-[44px] tabular-nums';
        link.textContent = `Collect (${formatBookletId(primary.id)})`;
        right.appendChild(link);
      } else {
        right.innerHTML = `<span class="text-[12px] text-text-muted tabular-nums">${escapeHtml(formatMoney(cus.totalBalance || 0))}</span>`;
      }

      row.append(infoLink, right);
      card.appendChild(row);
    }

    listHost.replaceChildren(card);
  }

  searchInput.addEventListener('input', renderList);
  await loadAll();
}

export const initPage = initAgentCustomersPage;
if (!window.__MW_AGENT_ROUTER__) initAgentCustomersPage();
