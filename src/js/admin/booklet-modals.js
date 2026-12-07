import {
  openModal,
  renderButton,
  renderFormField,
  renderInput,
  renderSearchableSelect
} from '../components/index.js';
import { toast } from '../core/ui.js';
import { bookletsService, settingsService } from '../services/index.js';

/**
 * Shared modal to generate a sequential batch of pre-printed booklets using bookletNumbering settings.
 */
export async function openGenerateBatchModal({ agents = [], onCreated }) {
  const numbering = await settingsService.getGroup('bookletNumbering');
  const pad = Number(numbering.padLength || 4);
  const prefixFull = `${numbering.prefix}${numbering.separator}${numbering.year}`;
  const startSeq = Number(numbering.nextSequence || 1);

  const countInput = renderInput({ type: 'number', value: '50', attrs: { min: '1', max: '500' } });
  const agentSelect = renderSearchableSelect({
    value: '',
    placeholder: 'Head Office stock (optional agent)',
    options: [
      { value: '', label: 'Head Office stock (unassigned)' },
      ...agents.map((a) => ({ value: a.id, label: `${a.name} — ${a.zone}` }))
    ]
  });

  const rangePreview = document.createElement('div');
  rangePreview.className = 'p-3 bg-surface-muted border border-border rounded-[var(--radius)] text-[13px] text-text tabular-nums';

  const updateRange = () => {
    const count = Math.max(1, Math.min(500, Number(countInput.value || 0)));
    const firstId = `${prefixFull}${numbering.separator}${String(startSeq).padStart(pad, '0')}`;
    const lastId = `${prefixFull}${numbering.separator}${String(startSeq + count - 1).padStart(pad, '0')}`;
    rangePreview.textContent = `Next range: ${firstId} to ${lastId} (${count} booklets)`;
  };
  countInput.addEventListener('input', updateRange);
  updateRange();

  const errEl = document.createElement('p');
  errEl.className = 'field-error hidden';

  const body = document.createElement('div');
  body.className = 'space-y-3';
  body.append(
    renderFormField({ label: 'Batch quantity', required: true, hint: 'Between 1 and 500 booklets', control: countInput }),
    renderFormField({ label: 'Assign stock to agent (optional)', control: agentSelect.element }),
    rangePreview,
    errEl
  );

  const submitBtn = renderButton({
    label: 'Generate batch',
    variant: 'primary',
    size: 'sm',
    onClick: async () => {
      errEl.classList.add('hidden');
      const count = Number(countInput.value);
      if (!Number.isInteger(count) || count < 1 || count > 500) {
        errEl.textContent = 'Enter a whole number between 1 and 500.';
        errEl.classList.remove('hidden');
        return;
      }
      submitBtn.disabled = true;
      try {
        const res = await bookletsService.generateBatch({
          count,
          assignedAgentId: agentSelect.getValue() || null
        });
        modal.close();
        toast(`Generated ${res.booklets.length} booklets`);
        onCreated?.(res);
      } catch (err) {
        errEl.textContent = err?.message || 'Unable to generate batch.';
        errEl.classList.remove('hidden');
        submitBtn.disabled = false;
      }
    }
  });

  const modal = openModal({
    title: 'Generate booklet batch',
    size: 'sm',
    content: body,
    footer: [
      renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => modal.close() }),
      submitBtn
    ]
  });
}
