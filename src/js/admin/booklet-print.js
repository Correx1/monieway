import { renderEmptyState, renderQrBlock, renderSelect } from '../components/index.js';
import { applyBranding, renderBrandMark } from '../core/branding.js';
import { APP_CONFIG } from '../core/config.js';
import { formatBookletId } from '../core/format.js';
import { requirePermission } from '../core/rbac.js';
import { authService, bookletsService } from '../services/index.js';

async function initBookletPrint() {
  const branding = await applyBranding();
  await authService.getCurrentSession();
  const session = requirePermission('booklets.qr.print', { surface: 'admin' });
  if (!session) return;

  const brandHost = document.getElementById('print-brand');
  const batchMount = document.getElementById('print-batch-mount');
  const backBtn = document.getElementById('print-back-btn');
  const printBtn = document.getElementById('print-sheet-btn');
  const sheetHeader = document.getElementById('print-sheet-header');
  const gridHost = document.getElementById('print-grid-host');
  if (!gridHost || !sheetHeader) return;

  if (brandHost) brandHost.replaceChildren(renderBrandMark(branding));
  backBtn?.addEventListener('click', () => { window.location.href = '/admin/booklets/batches.html'; });
  printBtn?.addEventListener('click', () => window.print());

  const params = new URLSearchParams(window.location.search);
  const singleBookletId = params.get('bookletId');
  let selectedBatchId = params.get('batchId') || '';

  const batchesRes = await bookletsService.listBatches({ pageSize: Infinity });
  const batches = batchesRes.items || [];
  if (!singleBookletId && !selectedBatchId && batches.length > 0) {
    selectedBatchId = batches[0].id;
  }

  if (!singleBookletId && batches.length > 0 && batchMount) {
    const select = renderSelect({
      value: selectedBatchId,
      options: batches.map((b) => ({ value: b.id, label: `${b.rangeLabel} (${b.count})` })),
      onChange: (val) => {
        selectedBatchId = val;
        renderSheet();
      }
    });
    select.classList.add('w-auto', 'min-w-[240px]');
    batchMount.replaceChildren(select);
  }

  async function renderSheet() {
    let items = [];
    let label = '';

    if (singleBookletId) {
      const b = await bookletsService.getById(singleBookletId);
      items = [b];
      label = `Single booklet QR — ${formatBookletId(b.id)}`;
    } else if (selectedBatchId) {
      const res = await bookletsService.getBatchBooklets(selectedBatchId);
      items = res.booklets;
      label = `Batch ${res.batch.id} (${items[0]?.id || ''} – ${items[items.length - 1]?.id || ''})`;
    }

    sheetHeader.innerHTML = `
      <span class="font-medium text-text">${branding.companyName || APP_CONFIG.appName} — Booklet QR Sheet</span>
      <span>${label} · ${items.length} QR code${items.length === 1 ? '' : 's'}</span>
    `;

    if (items.length === 0) {
      gridHost.replaceChildren(renderEmptyState({ message: 'No booklets found in this selection.' }));
      return;
    }

    const grid = document.createElement('div');
    grid.className = 'print-qr-grid';

    for (const b of items) {
      const qrCard = renderQrBlock({
        value: APP_CONFIG.getQrUrl(b.id),
        label: formatBookletId(b.id),
        sublabel: APP_CONFIG.qrGatePath + b.id,
        size: 136
      });
      qrCard.classList.add('print-qr-card', 'w-full', 'justify-center');
      grid.appendChild(qrCard);
    }

    gridHost.replaceChildren(grid);
  }

  renderSheet();
}

initBookletPrint();
