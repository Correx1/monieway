import {
  openModal,
  renderButton,
  renderFormField,
  renderMoneyInput,
  renderRadioGroup,
  renderTextarea
} from '../components/index.js';
import { formatBookletId, formatDate, formatMoney } from '../core/format.js';
import { toast } from '../core/ui.js';
import { collectionsService } from '../services/index.js';

/**
 * Shared Edit / Reversal request modal for Agent PWA entries.
 */
export function openAdjustmentRequestModal({ entry, onSubmitted } = {}) {
  let reqType = 'edit';
  const amountIn = renderMoneyInput({
    value: entry.amount,
    placeholder: 'Corrected amount'
  });
  const reasonIn = renderTextarea({
    rows: 2,
    placeholder: 'Explain why this entry needs editing or reversal...'
  });

  const amountWrap = renderFormField({
    label: 'Corrected amount (NGN)',
    required: true,
    control: amountIn.element
  });

  const typeGroup = renderRadioGroup({
    label: 'Request type',
    value: 'edit',
    inline: true,
    options: [
      { value: 'edit', label: 'Edit amount' },
      { value: 'reversal', label: 'Reverse entry' }
    ],
    onChange: (val) => {
      reqType = val;
      amountWrap.classList.toggle('hidden', val === 'reversal');
    }
  });

  const info = document.createElement('div');
  info.className = 'p-3 border border-border rounded-[var(--radius)] bg-surface-muted text-[13px] text-text-muted space-y-0.5';
  info.innerHTML = `
    <div class="font-medium text-text">${formatBookletId(entry.bookletId)} · ${formatDate(entry.date)}</div>
    <div>Original posted amount: <span class="font-medium text-text tabular-nums">${formatMoney(entry.amount)}</span></div>
  `;

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const form = document.createElement('form');
  form.className = 'space-y-3';
  form.append(
    info,
    typeGroup,
    amountWrap,
    renderFormField({ label: 'Reason for manager approval', required: true, control: reasonIn }),
    errEl
  );

  const modal = openModal({
    title: 'Request collection adjustment',
    size: 'sm',
    content: form,
    footer: [
      renderButton({
        label: 'Cancel',
        variant: 'secondary',
        className: 'min-h-[44px]',
        onClick: () => modal.close()
      }),
      renderButton({
        label: 'Submit request',
        variant: 'primary',
        className: 'min-h-[44px]',
        onClick: async () => {
          errEl.classList.add('hidden');
          const reason = reasonIn.value.trim();
          const newAmount = amountIn.getValue();
          if (!reason) {
            errEl.textContent = 'A clear reason is required.';
            errEl.classList.remove('hidden');
            return;
          }
          if (reqType === 'edit' && (!newAmount || newAmount <= 0)) {
            errEl.textContent = 'Enter a valid corrected amount greater than zero.';
            errEl.classList.remove('hidden');
            return;
          }
          try {
            await collectionsService.requestAdjustment({
              collectionId: entry.id,
              type: reqType,
              newAmount: reqType === 'reversal' ? 0 : newAmount,
              reason
            });
            modal.close();
            toast.success('Adjustment request sent for manager approval');
            if (typeof onSubmitted === 'function') await onSubmitted();
          } catch (err) {
            errEl.textContent = err?.message || 'Unable to submit adjustment request.';
            errEl.classList.remove('hidden');
          }
        }
      })
    ]
  });
}
