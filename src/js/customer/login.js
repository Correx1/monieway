import { initLoginPage } from '../core/auth-page.js';
import { openModal, renderButton, renderKvList } from '../components/index.js';
import { authService, settingsService } from '../services/index.js';

async function openForgotPasswordDialog() {
  const company = await settingsService.getGroup('company').catch(() => ({}));
  const content = document.createElement('div');
  content.className = 'space-y-3 text-[13px] text-text';
  content.innerHTML = '<p class="text-text-muted">To protect your savings, password resets are verified through your assigned field agent or customer support desk.</p>';
  content.appendChild(renderKvList({
    items: [
      { label: 'Support phone', value: company.supportPhone || company.phone || '—' },
      { label: 'Support email', value: company.supportEmail || company.email || '—' }
    ]
  }));

  const modal = openModal({
    title: 'Forgot password?',
    size: 'sm',
    content,
    footer: renderButton({ label: 'Close', variant: 'secondary', size: 'sm', onClick: () => modal.close() })
  });
}

initLoginPage({
  surface: 'customer',
  title: 'Customer sign in',
  subtitle: 'Savings tracker and booklets',
  fields: [
    { name: 'phone', label: 'Registered phone number', type: 'tel', placeholder: '08030001001', attrs: { autocomplete: 'tel' } },
    { name: 'password', label: 'Password', type: 'password', placeholder: 'Enter your password', attrs: { autocomplete: 'current-password' } }
  ],
  footerAction: {
    label: 'Forgot password?',
    onClick: openForgotPasswordDialog
  },
  onSubmit: ({ phone, password }) => authService.loginCustomer({ phone, password })
});
