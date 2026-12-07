import { renderButton, renderFormField, renderInput } from '../../components/index.js';
import { t } from '../../core/config.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const LABEL_FIELDS = [
  { key: 'savings', title: 'Savings term', hint: 'Used for contribution balances and portfolios (e.g. Savings, Thrift, Contribution).' },
  { key: 'interest', title: 'Interest term', hint: 'Used for return on completed terms (e.g. Interest, Profit Share, Bonus).' },
  { key: 'grant', title: 'Grant term', hint: 'Used for profit-funded loyal saver awards (e.g. Grant, Loyalty Award).' },
  { key: 'booklet', title: 'Booklet term', hint: 'Used for physical QR card/passbooks (e.g. Booklet, Card, Passbook).' },
  { key: 'agent', title: 'Agent term', hint: 'Used for field collection staff (e.g. Agent, Collector, Field Officer).' },
  { key: 'collection', title: 'Collection term', hint: 'Used for daily cash entries (e.g. Collection, Deposit Entry).' }
];

export async function renderLabelsSettings({ session }) {
  const canEdit = can('settings.labels.edit', session);
  const group = await settingsService.getGroupWithMeta('labels');
  const val = group.value;

  const card = document.createElement('section');
  card.className = 'card space-y-5';

  const header = renderSettingsHeader({
    title: 'Labels & wording',
    description: 'Central glossary used across dashboards, customer portal and reports so regulatory wording can be updated in one place.',
    meta: group,
    canEdit
  });
  card.appendChild(header.element);

  const previewBanner = document.createElement('div');
  previewBanner.className = 'p-3 border border-border rounded-[var(--radius)] bg-surface-muted text-[13px] text-text';
  const refreshPreview = () => {
    previewBanner.textContent = `Live copy preview: Customers record daily ${t('collection', { lower: true, plural: true })} into a physical ${t('booklet', { lower: true })} with their ${t('agent', { lower: true })} to earn ${t('interest', { lower: true })} on ${t('savings', { lower: true })} and qualify for a ${t('grant')}.`;
  };
  refreshPreview();
  card.appendChild(previewBanner);

  const form = document.createElement('form');
  form.className = 'space-y-4';

  const inputs = {};
  const grid = document.createElement('div');
  grid.className = 'grid grid-cols-1 sm:grid-cols-2 gap-4';

  for (const field of LABEL_FIELDS) {
    const input = renderInput({
      value: val[field.key] ?? '',
      disabled: !canEdit
    });
    inputs[field.key] = input;
    grid.appendChild(renderFormField({
      label: field.title,
      required: true,
      hint: field.hint,
      control: input
    }));
  }
  form.appendChild(grid);

  const errBox = document.createElement('p');
  errBox.className = 'field-error hidden';
  form.appendChild(errBox);

  if (canEdit) {
    const actions = document.createElement('div');
    actions.className = 'pt-2 border-t border-border flex justify-end';
    const saveBtn = renderButton({
      label: 'Save wording',
      variant: 'primary',
      size: 'sm',
      type: 'submit'
    });
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');

      const next = { ...val };
      for (const field of LABEL_FIELDS) {
        const cleaned = inputs[field.key].value.trim();
        if (!cleaned) {
          errBox.textContent = `${field.title} cannot be empty.`;
          errBox.classList.remove('hidden');
          return;
        }
        next[field.key] = cleaned;
      }

      saveBtn.disabled = true;
      try {
        await settingsService.updateGroup('labels', next);
        const refreshed = await settingsService.getGroupWithMeta('labels');
        header.updateMeta(refreshed);
        refreshPreview();
        toast.success('Labels updated across all portals');
      } catch (err) {
        errBox.textContent = err?.message || 'Unable to update labels.';
        errBox.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  card.appendChild(form);
  return card;
}
