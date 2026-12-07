import {
  renderButton,
  renderFormField,
  renderInput,
  renderSelect,
  renderSwitch,
  renderTextarea
} from '../../components/index.js';
import { t } from '../../core/config.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const FIELD_TYPES = [
  { value: 'text', label: 'Short text' },
  { value: 'textarea', label: 'Long text' },
  { value: 'money', label: 'Money (NGN)' },
  { value: 'number', label: 'Number' },
  { value: 'select', label: 'Choice' }
];

const CYCLES = [
  { value: 'monthly', label: 'Monthly' },
  { value: 'quarterly', label: 'Quarterly' },
  { value: 'biannual', label: 'Every 6 months' },
  { value: 'annual', label: 'Annual' }
];

function toFieldKey(label) {
  return String(label || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+(.)/g, (_m, chr) => chr.toUpperCase())
    .replace(/[^a-zA-Z0-9]/g, '');
}

export async function renderGrantsSettings({ session }) {
  const canEdit = can('settings.grants.edit', session);
  const group = await settingsService.getGroupWithMeta('grantPolicy');
  const draft = structuredClone(group.value || {});
  if (!Array.isArray(draft.applicationFields)) draft.applicationFields = [];

  const grantLabel = t('grant') || 'Grant';

  const card = document.createElement('section');
  card.className = 'card space-y-5';

  const header = renderSettingsHeader({
    title: `${grantLabel} policy & application form`,
    description: 'Configure profit pool allocation, eligibility criteria, review workflow and Customer Portal application fields.',
    meta: group,
    canEdit
  });
  card.appendChild(header.element);

  const enabledSw = renderSwitch({
    label: `Enable ${grantLabel} programme for customers`,
    hint: 'When disabled, customers cannot submit new Grant applications on their portal.',
    checked: draft.enabled !== false,
    disabled: !canEdit,
    onChange: (checked) => { draft.enabled = checked; }
  });

  const requireContSw = renderSwitch({
    label: 'Require unbroken continuous saving streak',
    hint: 'Honours Continuity Rules when verifying whether a customer qualifies.',
    checked: draft.requireContinuity !== false,
    disabled: !canEdit,
    onChange: (checked) => { draft.requireContinuity = checked; }
  });

  const row1 = document.createElement('div');
  row1.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';

  const pctIn = renderInput({
    type: 'number',
    value: String(draft.profitSharePercent ?? 5),
    disabled: !canEdit,
    attrs: { min: '0', max: '100', step: '0.5' },
    onInput: (v) => { draft.profitSharePercent = Number(v || 0); }
  });

  const cycleSel = renderSelect({
    value: draft.reviewFrequency || 'monthly',
    disabled: !canEdit,
    options: CYCLES,
    onChange: (v) => { draft.reviewFrequency = v; }
  });

  const monthsIn = renderInput({
    type: 'number',
    value: String(draft.minContinuousMonths ?? 6),
    disabled: !canEdit,
    attrs: { min: '1', max: '36' },
    onInput: (v) => { draft.minContinuousMonths = Math.max(1, Number(v || 1)); }
  });

  row1.append(
    renderFormField({ label: 'Profit share set aside (%)', control: pctIn }),
    renderFormField({ label: 'Cycle frequency', control: cycleSel }),
    renderFormField({ label: 'Minimum continuous months', control: monthsIn })
  );

  const summaryIn = renderTextarea({
    rows: 2,
    value: draft.policySummary || '',
    disabled: !canEdit,
    onInput: (v) => { draft.policySummary = v; }
  });

  const reviewIn = renderTextarea({
    rows: 2,
    value: draft.reviewProcessText || '',
    disabled: !canEdit,
    onInput: (v) => { draft.reviewProcessText = v; }
  });

  // Editable application form fields list
  const fieldsHost = document.createElement('div');
  fieldsHost.className = 'space-y-3 pt-2 border-t border-border';

  function renderFieldsBuilder() {
    fieldsHost.innerHTML = `
      <div class="space-y-0.5">
        <div class="text-[14px] font-medium text-text">Customer application form fields</div>
        <p class="text-[12px] text-text-muted">The Customer Portal application form is generated dynamically from this list.</p>
      </div>
    `;

    const wrap = document.createElement('div');
    wrap.className = 'border border-border rounded-[var(--radius)] overflow-x-auto';
    const table = document.createElement('table');
    table.className = 'table';
    table.innerHTML = `
      <thead>
        <tr>
          <th>Field label</th>
          <th>Key</th>
          <th>Input type</th>
          <th>Required</th>
          ${canEdit ? '<th class="text-right">Actions</th>' : ''}
        </tr>
      </thead>
      <tbody></tbody>
    `;
    const tbody = table.querySelector('tbody');

    draft.applicationFields.forEach((field, idx) => {
      const tr = document.createElement('tr');

      const labelTd = document.createElement('td');
      const labelIn = renderInput({
        value: field.label || '',
        disabled: !canEdit,
        onInput: (v) => {
          field.label = v;
          if (!field.keyLocked) {
            field.key = toFieldKey(v) || `field${idx + 1}`;
            keyIn.value = field.key;
          }
        }
      });
      labelIn.classList.add('min-w-[160px]');
      labelTd.appendChild(labelIn);

      const keyTd = document.createElement('td');
      const keyIn = renderInput({
        value: field.key || '',
        disabled: !canEdit,
        onInput: (v) => {
          field.keyLocked = true;
          field.key = v.trim();
        }
      });
      keyIn.classList.add('w-36', 'font-mono', 'text-[12px]');
      keyTd.appendChild(keyIn);

      const typeTd = document.createElement('td');
      typeTd.appendChild(renderSelect({
        value: field.type || 'text',
        disabled: !canEdit,
        options: FIELD_TYPES,
        onChange: (v) => { field.type = v; }
      }));

      const reqTd = document.createElement('td');
      reqTd.appendChild(renderSwitch({
        checked: Boolean(field.required),
        disabled: !canEdit,
        onChange: (checked) => { field.required = checked; }
      }));

      tr.append(labelTd, keyTd, typeTd, reqTd);

      if (canEdit) {
        const actTd = document.createElement('td');
        actTd.className = 'text-right whitespace-nowrap space-x-1';
        if (idx > 0) {
          actTd.appendChild(renderButton({
            label: 'Up',
            variant: 'ghost',
            size: 'sm',
            onClick: () => {
              const tmp = draft.applicationFields[idx - 1];
              draft.applicationFields[idx - 1] = field;
              draft.applicationFields[idx] = tmp;
              renderFieldsBuilder();
            }
          }));
        }
        actTd.appendChild(renderButton({
          label: 'Remove',
          variant: 'ghost',
          size: 'sm',
          onClick: () => {
            draft.applicationFields.splice(idx, 1);
            renderFieldsBuilder();
          }
        }));
        tr.appendChild(actTd);
      }

      tbody.appendChild(tr);
    });

    wrap.appendChild(table);
    fieldsHost.appendChild(wrap);

    if (canEdit) {
      fieldsHost.appendChild(renderButton({
        label: 'Add form field',
        variant: 'secondary',
        size: 'sm',
        icon: 'plus',
        onClick: () => {
          draft.applicationFields.push({
            key: `customField${draft.applicationFields.length + 1}`,
            label: 'New field',
            type: 'text',
            required: false
          });
          renderFieldsBuilder();
        }
      }));
    }
  }

  renderFieldsBuilder();

  card.append(
    enabledSw,
    requireContSw,
    row1,
    renderFormField({ label: 'Policy summary', control: summaryIn }),
    renderFormField({ label: 'Review process description', control: reviewIn }),
    fieldsHost
  );

  if (canEdit) {
    const footer = document.createElement('div');
    footer.className = 'pt-3 border-t border-border flex justify-end';
    const saveBtn = renderButton({
      label: `Save ${grantLabel.toLowerCase()} policy`,
      variant: 'primary',
      size: 'sm',
      onClick: async () => {
        if (draft.applicationFields.some((f) => !f.label?.trim() || !f.key?.trim())) {
          toast.error('Every application field must have a label and key.');
          return;
        }
        saveBtn.disabled = true;
        try {
          const cleanPayload = {
            ...draft,
            applicationFields: draft.applicationFields.map(({ keyLocked: _unused, ...rest }) => rest)
          };
          await settingsService.updateGroup('grantPolicy', cleanPayload);
          const refreshed = await settingsService.getGroupWithMeta('grantPolicy');
          header.updateMeta(refreshed);
          toast.success(`${grantLabel} policy saved`);
        } catch (err) {
          toast.error(err?.message || 'Unable to save grant policy.');
        } finally {
          saveBtn.disabled = false;
        }
      }
    });
    footer.appendChild(saveBtn);
    card.appendChild(footer);
  }

  return card;
}
