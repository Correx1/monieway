import {
  renderButton,
  renderCheckbox,
  renderFormField,
  renderInput,
  renderSelect,
  renderTextarea
} from '../../components/index.js';
import { can } from '../../core/rbac.js';
import { toast } from '../../core/ui.js';
import { settingsService } from '../../services/index.js';
import { renderSettingsHeader } from './shared.js';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export async function renderGeneralSettings({ session }) {
  const canEdit = can('settings.general.edit', session);
  const group = await settingsService.getGroupWithMeta('company');
  const val = group.value;

  const card = document.createElement('section');
  card.className = 'card space-y-5';

  const header = renderSettingsHeader({
    title: 'General company settings',
    description: 'Company profile, customer support contacts, locale formatting, working days and receipt footer.',
    meta: group,
    canEdit
  });
  card.appendChild(header.element);

  const form = document.createElement('form');
  form.className = 'space-y-4';

  const nameInput = renderInput({ value: val.name, disabled: !canEdit });
  const addressInput = renderInput({ value: val.address, disabled: !canEdit });
  const cityInput = renderInput({ value: val.city, disabled: !canEdit });
  const stateInput = renderInput({ value: val.state, disabled: !canEdit });
  const countryInput = renderInput({ value: val.country, disabled: !canEdit });

  const phoneInput = renderInput({ type: 'tel', value: val.phone, disabled: !canEdit });
  const emailInput = renderInput({ type: 'email', value: val.email, disabled: !canEdit });
  const supportPhoneInput = renderInput({ type: 'tel', value: val.supportPhone, disabled: !canEdit });
  const supportEmailInput = renderInput({ type: 'email', value: val.supportEmail, disabled: !canEdit });

  const currencySymbolInput = renderInput({ value: val.currencySymbol, disabled: !canEdit });
  const currencyCodeInput = renderInput({ value: val.currencyCode, disabled: !canEdit });
  const currencyFormatInput = renderInput({ value: val.currencyFormat, disabled: !canEdit });

  const dateFormatSelect = renderSelect({
    value: val.dateFormat,
    disabled: !canEdit,
    options: [
      { value: 'DD MMM YYYY', label: 'DD MMM YYYY (e.g. 03 Dec 2026)' },
      { value: 'YYYY-MM-DD', label: 'YYYY-MM-DD (e.g. 2026-12-03)' },
      { value: 'DD/MM/YYYY', label: 'DD/MM/YYYY (e.g. 03/12/2026)' },
      { value: 'MMM DD, YYYY', label: 'MMM DD, YYYY (e.g. Dec 03, 2026)' }
    ]
  });

  const timezoneSelect = renderSelect({
    value: val.timezone,
    disabled: !canEdit,
    options: [
      { value: 'Africa/Lagos', label: 'Africa/Lagos (WAT, UTC+1)' },
      { value: 'UTC', label: 'UTC' }
    ]
  });

  const receiptFooterInput = renderTextarea({
    rows: 2,
    value: val.receiptFooter,
    disabled: !canEdit
  });

  const selectedDays = new Set(Array.isArray(val.workingDays) ? val.workingDays : []);
  const daysWrap = document.createElement('div');
  daysWrap.className = 'flex flex-wrap gap-4 pt-1';
  for (const day of DAYS_OF_WEEK) {
    const cb = renderCheckbox({
      label: day,
      checked: selectedDays.has(day),
      disabled: !canEdit,
      onChange: (checked) => {
        if (checked) selectedDays.add(day);
        else selectedDays.delete(day);
      }
    });
    daysWrap.appendChild(cb);
  }

  form.appendChild(renderFormField({ label: 'Company legal name', required: true, control: nameInput }));
  form.appendChild(renderFormField({ label: 'Head office address', required: true, control: addressInput }));

  const locRow = document.createElement('div');
  locRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
  locRow.appendChild(renderFormField({ label: 'City', control: cityInput }));
  locRow.appendChild(renderFormField({ label: 'State', control: stateInput }));
  locRow.appendChild(renderFormField({ label: 'Country', control: countryInput }));
  form.appendChild(locRow);

  const contactRow = document.createElement('div');
  contactRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  contactRow.appendChild(renderFormField({ label: 'Primary phone', required: true, control: phoneInput }));
  contactRow.appendChild(renderFormField({ label: 'Primary email', required: true, control: emailInput }));
  form.appendChild(contactRow);

  const supportRow = document.createElement('div');
  supportRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  supportRow.appendChild(renderFormField({ label: 'Customer support phone', control: supportPhoneInput }));
  supportRow.appendChild(renderFormField({ label: 'Customer support email', control: supportEmailInput }));
  form.appendChild(supportRow);

  const fmtRow = document.createElement('div');
  fmtRow.className = 'grid grid-cols-1 sm:grid-cols-3 gap-3';
  fmtRow.appendChild(renderFormField({ label: 'Currency symbol', control: currencySymbolInput }));
  fmtRow.appendChild(renderFormField({ label: 'Currency code', control: currencyCodeInput }));
  fmtRow.appendChild(renderFormField({ label: 'Currency format', control: currencyFormatInput }));
  form.appendChild(fmtRow);

  const timeRow = document.createElement('div');
  timeRow.className = 'grid grid-cols-1 sm:grid-cols-2 gap-3';
  timeRow.appendChild(renderFormField({ label: 'Date format', control: dateFormatSelect }));
  timeRow.appendChild(renderFormField({ label: 'Timezone', control: timezoneSelect }));
  form.appendChild(timeRow);

  form.appendChild(renderFormField({ label: 'Receipt & booklet footer text', control: receiptFooterInput }));
  form.appendChild(renderFormField({ label: 'Working collection days', control: daysWrap }));

  const errBox = document.createElement('p');
  errBox.className = 'field-error hidden';
  form.appendChild(errBox);

  if (canEdit) {
    const actions = document.createElement('div');
    actions.className = 'pt-2 border-t border-border flex justify-end';
    const saveBtn = renderButton({
      label: 'Save general settings',
      variant: 'primary',
      size: 'sm',
      type: 'submit'
    });
    actions.appendChild(saveBtn);
    form.appendChild(actions);

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');

      if (!nameInput.value.trim() || !addressInput.value.trim() || !phoneInput.value.trim() || !emailInput.value.trim()) {
        errBox.textContent = 'Company name, address, primary phone and primary email are required.';
        errBox.classList.remove('hidden');
        return;
      }

      saveBtn.disabled = true;
      try {
        await settingsService.updateGroup('company', {
          ...val,
          name: nameInput.value.trim(),
          address: addressInput.value.trim(),
          city: cityInput.value.trim(),
          state: stateInput.value.trim(),
          country: countryInput.value.trim(),
          phone: phoneInput.value.trim(),
          email: emailInput.value.trim(),
          supportPhone: supportPhoneInput.value.trim(),
          supportEmail: supportEmailInput.value.trim(),
          currencySymbol: currencySymbolInput.value.trim(),
          currencyCode: currencyCodeInput.value.trim(),
          currencyFormat: currencyFormatInput.value.trim(),
          dateFormat: dateFormatSelect.value,
          timezone: timezoneSelect.value,
          receiptFooter: receiptFooterInput.value.trim(),
          workingDays: DAYS_OF_WEEK.filter((d) => selectedDays.has(d))
        });
        const refreshed = await settingsService.getGroupWithMeta('company');
        header.updateMeta(refreshed);
        toast.success('General settings saved');
      } catch (err) {
        errBox.textContent = err?.message || 'Failed to save general settings.';
        errBox.classList.remove('hidden');
      } finally {
        saveBtn.disabled = false;
      }
    });
  }

  card.appendChild(form);
  return card;
}
