import {
  ALL_DEMO_PERSONAS,
  applyAuthBranding,
  bindPasswordToggles,
  createBannerController,
  createDemoAccountDropdown,
  createFieldValidator,
  navigateToSurfaceHome
} from './core/auth-page.js';
import { applyBranding } from './core/branding.js';
import { escapeHtml } from './core/format.js';
import { getSession, isSessionExpired } from './core/session.js';
import { openModal, renderButton, renderKvList } from './components/index.js';
import { isValidNigerianPhone, normalizeNigerianPhone } from './admin/customer-modals.js';
import { authService, settingsService } from './services/index.js';

async function openForgotPasswordModal(company = {}) {
  const content = document.createElement('div');
  content.className = 'space-y-3 text-[13px] text-text';
  content.innerHTML = '<p class="text-text-muted">To reset your password, contact your assigned field agent, administrator, or customer support desk.</p>';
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

async function signInWithIdentifier(identifier, password) {
  const clean = String(identifier || '').trim();
  if (clean.includes('@')) {
    return authService.loginStaff({ email: clean, password });
  }

  const normalized = normalizeNigerianPhone(clean).replace(/\s+/g, '');
  try {
    return await authService.loginAgent({ phone: normalized, password });
  } catch (err) {
    if (err?.code === 'INVALID_CREDENTIALS') {
      return authService.loginCustomer({ phone: normalized, password });
    }
    throw err;
  }
}

function validateIdentifier(value) {
  if (!value) return 'Enter your email address or phone number.';
  if (value.includes('@')) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      return 'Enter a valid email address.';
    }
    return '';
  }
  if (!isValidNigerianPhone(value)) {
    return 'Enter a valid email address or Nigerian phone number.';
  }
  return '';
}

async function initEntry() {
  const [branding, allSettings] = await Promise.all([
    applyBranding(),
    settingsService.getAll().catch(() => ({}))
  ]);
  applyAuthBranding(branding);

  const params = new URLSearchParams(window.location.search);
  const forceChooser = params.get('choose') === '1';
  const session = getSession();

  if (session && !isSessionExpired(session) && !forceChooser) {
    await navigateToSurfaceHome(session);
    return;
  }

  bindPasswordToggles(document);

  const activeBanner = document.getElementById('active-session-banner');
  if (activeBanner && session && !isSessionExpired(session)) {
    activeBanner.innerHTML = `
      <div class="min-w-0">
        <div class="font-medium text-text truncate">Signed in as ${escapeHtml(session.name)}</div>
        <div class="text-text-muted">${escapeHtml(session.roleName || session.surface)}</div>
      </div>
    `;
    const btnGroup = document.createElement('div');
    btnGroup.className = 'flex items-center gap-1.5 shrink-0';
    btnGroup.append(
      renderButton({
        label: 'Continue',
        variant: 'secondary',
        size: 'sm',
        onClick: () => navigateToSurfaceHome(session)
      }),
      renderButton({
        label: 'Log out',
        variant: 'ghost',
        size: 'sm',
        onClick: async () => {
          await authService.logout();
          window.location.replace('/');
        }
      })
    );
    activeBanner.appendChild(btnGroup);
    activeBanner.classList.remove('hidden');
  }

  const form = document.getElementById('signin-form');
  const identifierInput = document.getElementById('entry-identifier');
  const passwordInput = document.getElementById('entry-password');
  const submitBtn = document.getElementById('signin-submit');
  const forgotBtn = document.getElementById('forgot-password-btn');
  const demoMount = document.getElementById('demo-dropdown-mount');

  const banner = createBannerController(document.getElementById('auth-error-banner'));
  const identifierField = createFieldValidator(identifierInput, document.getElementById('entry-identifier-error'));
  const passwordField = createFieldValidator(passwordInput, document.getElementById('entry-password-error'));

  identifierInput?.addEventListener('input', () => {
    identifierField.setFieldError('');
    banner.setError('');
  });
  passwordInput?.addEventListener('input', () => {
    passwordField.setFieldError('');
    banner.setError('');
  });

  if (forgotBtn) {
    forgotBtn.addEventListener('click', () => openForgotPasswordModal(allSettings?.company || {}));
  }

  if (demoMount) {
    demoMount.replaceChildren(createDemoAccountDropdown({
      personas: ALL_DEMO_PERSONAS,
      onSelect: async (persona) => {
        banner.setError('');
        identifierField.setFieldError('');
        passwordField.setFieldError('');
        try {
          const nextSession = await authService.loginAsDemo(persona.id);
          await navigateToSurfaceHome(nextSession);
        } catch (err) {
          banner.setError(err?.message || 'Unable to sign in with demo account.');
        }
      }
    }));
  }

  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      banner.setError('');

      const identifier = identifierInput?.value.trim() || '';
      const password = passwordInput?.value.trim() || '';
      const idErr = validateIdentifier(identifier);
      const pwErr = password ? '' : 'Password is required.';

      identifierField.setFieldError(idErr);
      passwordField.setFieldError(pwErr);

      if (idErr) {
        identifierInput?.focus();
        return;
      }
      if (pwErr) {
        passwordInput?.focus();
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';
      }
      try {
        const nextSession = await signInWithIdentifier(identifier, password);
        await navigateToSurfaceHome(nextSession);
      } catch (err) {
        banner.setError(err?.message || 'Invalid login credentials.');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Sign In';
        }
      }
    });
  }
}

initEntry();
