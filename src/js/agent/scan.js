import { Html5Qrcode } from 'html5-qrcode';
import { initAgentShell, navigateAgent } from './shell.js';
import { renderButton, renderFormField, renderInput } from '../components/index.js';
import { t } from '../core/config.js';
import { escapeHtml, formatBookletId, formatMoney } from '../core/format.js';
import { toast } from '../core/ui.js';
import { bookletsService } from '../services/index.js';

/**
 * Extract a booklet ID from either a QR gate URL (/q/:bookletId) or raw booklet ID string.
 */
export function extractBookletId(rawText) {
  const clean = String(rawText || '').trim();
  if (!clean) return '';

  const gateMatch = clean.match(/\/q\/([^/?#]+)/i);
  if (gateMatch && gateMatch[1]) {
    return decodeURIComponent(gateMatch[1]).trim().toUpperCase();
  }

  try {
    const u = new URL(clean);
    const paramId = u.searchParams.get('bookletId') || u.searchParams.get('id');
    if (paramId) return paramId.trim().toUpperCase();
  } catch {
    // Not a full URL — inspect as plain text/path
  }

  return clean.toUpperCase();
}

async function initScanPage() {
  const shell = await initAgentShell({
    pageId: 'scan',
    title: 'Scan & Collect',
    subtitle: 'Scan a customer QR sticker, enter a booklet ID, or pick an assigned booklet',
    permission: 'collections.create'
  });
  if (!shell) return;

  const { contentEl, session } = shell;
  const bookletLabel = t('booklet') || 'Booklet';
  let scanner = null;
  let scanning = false;

  const statusHost = document.createElement('div');

  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 lg:grid-cols-[1.15fr_1fr] gap-6 items-start';

  const leftCol = document.createElement('div');
  leftCol.className = 'space-y-5';

  const scannerCard = document.createElement('section');
  scannerCard.className = 'card p-5 space-y-4';

  const manualCard = document.createElement('section');
  manualCard.className = 'card p-5 space-y-3';

  const quickCard = document.createElement('section');
  quickCard.className = 'card p-5 space-y-3';

  leftCol.append(scannerCard, manualCard);
  grid.append(leftCol, quickCard);
  contentEl.append(statusHost, grid);

  async function stopCamera() {
    if (!scanner || !scanning) return;
    scanning = false;
    try {
      await scanner.stop();
      await scanner.clear();
    } catch {
      // Ignore stop error
    }
    startBtn.classList.remove('hidden');
    stopBtn.classList.add('hidden');
  }

  async function handleResolvedBooklet(rawCode) {
    const bookletId = extractBookletId(rawCode);
    if (!bookletId) {
      toast.error(`Enter or scan a valid ${bookletLabel.toLowerCase()} ID.`);
      return;
    }

    statusHost.innerHTML = '';
    try {
      const resolved = await bookletsService.resolveQrCode(bookletId);
      const { booklet, customer, isAssigned } = resolved;

      if (isAssigned && (booklet.status === 'active' || booklet.status === 'matured')) {
        await stopCamera();
        navigateAgent(`/agent/collect.html?bookletId=${encodeURIComponent(booklet.id)}`);
        return;
      }

      const card = document.createElement('div');
      card.className = 'card p-4 border-border flex flex-wrap items-center justify-between gap-3';
      if (booklet.status === 'unused') {
        const info = document.createElement('div');
        info.className = 'space-y-0.5';
        info.innerHTML = `
          <div class="text-[14px] font-semibold text-text">Unused ${escapeHtml(bookletLabel.toLowerCase())}: ${escapeHtml(formatBookletId(booklet.id))}</div>
          <p class="text-[13px] text-text-muted">This pre-printed booklet has not been assigned to a customer yet.</p>
        `;
        card.append(
          info,
          renderButton({
            label: 'Assign during onboarding',
            variant: 'secondary',
            size: 'sm',
            icon: 'plus',
            onClick: () => {
              navigateAgent(`/agent/onboard.html?bookletId=${encodeURIComponent(booklet.id)}`);
            }
          })
        );
      } else {
        card.innerHTML = `
          <div class="space-y-0.5">
            <div class="text-[14px] font-semibold text-text">${escapeHtml(formatBookletId(booklet.id))} (${escapeHtml(customer?.name || 'Customer')})</div>
            <p class="text-[13px] text-text-muted">Booklet status is "${escapeHtml(booklet.status)}" and cannot accept new daily collections.</p>
          </div>
        `;
      }
      statusHost.replaceChildren(card);
    } catch (err) {
      const errCard = document.createElement('div');
      errCard.className = 'card p-4 border-danger text-[13px] text-danger';
      errCard.textContent = err?.message || 'Booklet not found.';
      statusHost.replaceChildren(errCard);
    }
  }

  // 1. Camera QR scanner block
  scannerCard.innerHTML = `
    <div class="space-y-0.5">
      <h2 class="section-title">Scan QR code</h2>
      <p class="text-[13px] text-text-muted">Point camera at the QR sticker on the customer's ${escapeHtml(bookletLabel.toLowerCase())}.</p>
    </div>
  `;

  const viewport = document.createElement('div');
  viewport.id = 'qr-reader';
  viewport.className = 'w-full h-[240px] border border-border rounded-[var(--radius)] bg-surface-muted overflow-hidden flex items-center justify-center text-[13px] text-text-muted';
  viewport.textContent = 'Camera preview inactive';

  const cameraErr = document.createElement('p');
  cameraErr.className = 'hidden text-[13px] text-danger';

  const startBtn = renderButton({
    label: 'Start camera scan',
    variant: 'primary',
    size: 'sm',
    icon: 'qr-code',
    onClick: async () => {
      cameraErr.classList.add('hidden');
      try {
        viewport.textContent = '';
        scanner = new Html5Qrcode('qr-reader');
        scanning = true;
        startBtn.classList.add('hidden');
        stopBtn.classList.remove('hidden');

        await scanner.start(
          { facingMode: 'environment' },
          { fps: 10, qrbox: { width: 200, height: 200 } },
          (decodedText) => {
            handleResolvedBooklet(decodedText);
          }
        );
      } catch (err) {
        scanning = false;
        startBtn.classList.remove('hidden');
        stopBtn.classList.add('hidden');
        viewport.textContent = 'Camera unavailable on this device or permission denied. Use manual entry below.';
        cameraErr.textContent = err?.message || 'Unable to access camera.';
        cameraErr.classList.remove('hidden');
      }
    }
  });

  const stopBtn = renderButton({
    label: 'Stop camera',
    variant: 'secondary',
    size: 'sm',
    onClick: () => stopCamera()
  });
  stopBtn.classList.add('hidden');

  const scanActions = document.createElement('div');
  scanActions.className = 'pt-2 border-t border-border flex items-center justify-end gap-2';
  scanActions.append(startBtn, stopBtn);

  scannerCard.append(viewport, cameraErr, scanActions);

  // 2. Manual fallback
  manualCard.innerHTML = `<div class="section-title">Enter ${escapeHtml(bookletLabel.toLowerCase())} ID manually</div>`;
  const manualForm = document.createElement('form');
  manualForm.className = 'flex flex-col sm:flex-row sm:items-end gap-2.5';

  const codeIn = renderInput({
    placeholder: 'e.g. MW-2026-0001 or /q/MW-2026-0001',
    attrs: { autocomplete: 'off' }
  });
  codeIn.classList.add('uppercase');

  const fieldWrap = renderFormField({ label: `${bookletLabel} ID or QR link`, control: codeIn });
  fieldWrap.classList.add('flex-1', 'min-w-0');

  const openBtn = renderButton({
    label: `Open ${bookletLabel.toLowerCase()}`,
    variant: 'secondary',
    size: 'sm',
    icon: 'arrow-right',
    type: 'submit',
    className: 'shrink-0 h-[38px]'
  });

  manualForm.append(fieldWrap, openBtn);
  manualForm.addEventListener('submit', (e) => {
    e.preventDefault();
    handleResolvedBooklet(codeIn.value);
  });
  manualCard.appendChild(manualForm);

  // 3. Assigned active booklets quick list
  const quickHead = document.createElement('div');
  quickHead.className = 'flex items-center justify-between gap-2 pb-2 border-b border-border';
  quickHead.innerHTML = `<div class="section-title">Your assigned ${escapeHtml(bookletLabel.toLowerCase())}s</div>`;
  const countPill = document.createElement('span');
  countPill.className = 'mw-badge mw-badge-neutral';
  countPill.textContent = '—';
  quickHead.appendChild(countPill);
  quickCard.appendChild(quickHead);

  try {
    const res = await bookletsService.list({
      filters: { assignedAgentId: session.userId, status: 'active' },
      pageSize: 8
    });
    const list = res.items || [];
    countPill.textContent = `${list.length} active`;

    if (list.length === 0) {
      const empty = document.createElement('p');
      empty.className = 'text-[13px] text-text-muted py-4 text-center';
      empty.textContent = `No active ${bookletLabel.toLowerCase()}s assigned yet.`;
      quickCard.appendChild(empty);
    } else {
      const ul = document.createElement('div');
      ul.className = 'divide-y divide-border border border-border rounded-[var(--radius)] overflow-hidden';
      for (const b of list) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'w-full px-3.5 py-2.5 flex items-center justify-between gap-3 text-left hover:bg-surface-muted transition-colors cursor-pointer';
        btn.innerHTML = `
          <div class="min-w-0">
            <div class="text-[13.5px] font-medium text-text truncate">${escapeHtml(b.customerName)}</div>
            <div class="text-[12px] text-text-muted tabular-nums">${escapeHtml(formatBookletId(b.id))} · ${escapeHtml(b.packageName)}</div>
          </div>
          <div class="text-right shrink-0 tabular-nums">
            <div class="text-[13px] font-semibold text-text">${escapeHtml(formatMoney(b.balance))}</div>
            <div class="text-[11px] text-text-muted">Due ${b.dailyAmount ? escapeHtml(formatMoney(b.dailyAmount)) : 'Flexible'}</div>
          </div>
        `;
        btn.addEventListener('click', () => handleResolvedBooklet(b.id));
        ul.appendChild(btn);
      }
      quickCard.appendChild(ul);
    }
  } catch {
    // Ignore quick list failure
  }

  window.addEventListener('beforeunload', () => {
    stopCamera();
  });
}

export const initPage = initScanPage;
if (!window.__MW_AGENT_ROUTER__) initScanPage();
