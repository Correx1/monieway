import { applyBranding } from './branding.js';
import { getHomeRouteForSurface, getSession, isSessionExpired } from './session.js';
import { renderIcon } from '../components/index.js';
import { authService } from '../services/index.js';

export const ALL_DEMO_PERSONAS = [
  { id: 'founder', label: 'Founder', roleTag: 'Super Admin', hint: 'All modules & settings', surface: 'admin' },
  { id: 'manager', label: 'Manager', roleTag: 'Operations', hint: 'Approvals & reconciliation', surface: 'admin' },
  { id: 'accountant', label: 'Accountant', roleTag: 'Finance', hint: 'Reports & audit oversight', surface: 'admin' },
  { id: 'agent', label: 'Chinedu Eze', roleTag: 'Field Agent', hint: 'QR scan & collections PWA', surface: 'agent' },
  { id: 'customer', label: 'Ngozi Okafor', roleTag: 'Customer', hint: 'Savings & withdrawals', surface: 'customer' }
];

export function getSafeNextUrl(surface) {
  const params = new URLSearchParams(window.location.search);
  const next = params.get('next');
  if (next && next.startsWith('/') && !next.startsWith('//')) {
    const surfacePrefix = `/${surface}/`;
    if (next.startsWith(surfacePrefix) || next.startsWith('/q/')) {
      return next;
    }
  }
  return getHomeRouteForSurface(surface);
}

export async function navigateToSurfaceHome(session) {
  const target = getSafeNextUrl(session.surface);
  try {
    const res = await fetch(target, { method: 'HEAD' });
    if (res.ok) {
      window.location.replace(target);
      return true;
    }
  } catch {
    // Fallback to location replace below
  }
  window.location.replace(getHomeRouteForSurface(session.surface));
  return true;
}

/**
 * Sync dynamic Settings branding (logo + company name) onto an HTML auth page.
 */
export function applyAuthBranding(branding = {}) {
  const company = branding.companyName || 'MonieWay';
  const logoEl = document.getElementById('brand-logo');
  if (logoEl && branding.logoUrl) {
    logoEl.src = branding.logoUrl;
    logoEl.alt = company;
  }
  const copyEl = document.getElementById('brand-copyright');
  if (copyEl) {
    copyEl.textContent = `© ${new Date().getFullYear()} ${company}`;
  }
}

/**
 * Controller for the HTML error banner (#auth-error-banner).
 */
export function createBannerController(bannerEl) {
  return {
    setError(msg) {
      if (!bannerEl) return;
      if (!msg) {
        bannerEl.textContent = '';
        bannerEl.classList.add('hidden');
        return;
      }
      bannerEl.textContent = msg;
      bannerEl.classList.remove('hidden');
    }
  };
}

/**
 * Controller for per-field inline validation errors on real HTML inputs.
 */
export function createFieldValidator(inputEl, errorEl) {
  const setFieldError = (msg) => {
    if (!inputEl || !errorEl) return;
    if (!msg) {
      errorEl.textContent = '';
      errorEl.classList.add('hidden');
      inputEl.classList.remove('input-error');
      inputEl.removeAttribute('aria-invalid');
      inputEl.removeAttribute('aria-describedby');
      return;
    }
    errorEl.textContent = msg;
    errorEl.classList.remove('hidden');
    inputEl.classList.add('input-error');
    inputEl.setAttribute('aria-invalid', 'true');
    if (errorEl.id) inputEl.setAttribute('aria-describedby', errorEl.id);
  };

  return { setFieldError };
}

/**
 * Reusable password visibility toggle binder for any [data-toggle-password="<inputId>"] button in HTML.
 */
export function bindPasswordToggles(root = document) {
  const buttons = root.querySelectorAll('[data-toggle-password]');
  for (const btn of buttons) {
    const targetId = btn.getAttribute('data-toggle-password');
    const input = targetId ? document.getElementById(targetId) : null;
    if (!input) continue;

    let visible = false;
    btn.replaceChildren(renderIcon('eye', { size: 15 }));

    btn.addEventListener('click', () => {
      visible = !visible;
      input.type = visible ? 'text' : 'password';
      btn.setAttribute('aria-label', visible ? 'Hide password' : 'Show password');
      btn.setAttribute('aria-pressed', String(visible));
      btn.replaceChildren(renderIcon(visible ? 'eye-off' : 'eye', { size: 15 }));
    });
  }
}

/**
 * Reusable compact "Demo account" dropdown mounted into #demo-dropdown-mount.
 */
export function createDemoAccountDropdown({
  personas = ALL_DEMO_PERSONAS,
  onSelect,
  label = 'Demo account'
} = {}) {
  const wrap = document.createElement('div');
  wrap.className = 'relative';

  const trigger = document.createElement('button');
  trigger.type = 'button';
  trigger.setAttribute('aria-haspopup', 'menu');
  trigger.setAttribute('aria-expanded', 'false');
  trigger.className = 'h-8 px-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium text-text-muted hover:text-text bg-surface border border-border hover:border-border-strong hover:bg-surface-muted rounded-[var(--radius)] transition-colors cursor-pointer';
  const lbl = document.createElement('span');
  lbl.textContent = label;
  trigger.append(
    renderIcon('user', { size: 13 }),
    lbl,
    renderIcon('chevron-down', { size: 13 })
  );

  const menu = document.createElement('div');
  menu.setAttribute('role', 'menu');
  menu.className = 'popover hidden absolute right-0 mt-1.5 w-64 z-40 py-1';

  const heading = document.createElement('div');
  heading.className = 'px-3 py-1.5 text-[11px] font-medium uppercase tracking-wider text-text-muted border-b border-border';
  heading.textContent = 'Switch demo account';
  menu.appendChild(heading);

  const itemsWrap = document.createElement('div');
  itemsWrap.className = 'py-1 max-h-80 overflow-y-auto';

  const closeMenu = () => {
    menu.classList.add('hidden');
    trigger.setAttribute('aria-expanded', 'false');
  };

  const openMenu = () => {
    menu.classList.remove('hidden');
    trigger.setAttribute('aria-expanded', 'true');
  };

  for (const persona of personas) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.setAttribute('role', 'menuitem');
    btn.className = 'w-full text-left px-3 py-2 hover:bg-surface-muted transition-colors flex items-center justify-between gap-2 cursor-pointer disabled:opacity-50';

    const left = document.createElement('div');
    left.className = 'min-w-0';
    const titleEl = document.createElement('div');
    titleEl.className = 'text-[13px] font-medium text-text truncate';
    titleEl.textContent = persona.label;
    const hintEl = document.createElement('div');
    hintEl.className = 'text-[11px] text-text-muted truncate';
    hintEl.textContent = persona.hint || '';
    left.append(titleEl, hintEl);

    const tagEl = document.createElement('span');
    tagEl.className = 'text-[11px] text-text-muted border border-border rounded-[var(--radius)] px-1.5 py-0.5 shrink-0 bg-bg';
    tagEl.textContent = persona.roleTag || persona.surface;

    btn.append(left, tagEl);
    btn.addEventListener('click', async () => {
      const buttons = itemsWrap.querySelectorAll('button');
      for (const b of buttons) b.disabled = true;
      lbl.textContent = 'Signing in...';
      try {
        await onSelect?.(persona);
        closeMenu();
      } finally {
        lbl.textContent = label;
        for (const b of buttons) b.disabled = false;
      }
    });
    itemsWrap.appendChild(btn);
  }

  menu.appendChild(itemsWrap);
  wrap.append(trigger, menu);

  trigger.addEventListener('click', (e) => {
    e.stopPropagation();
    if (menu.classList.contains('hidden')) openMenu();
    else closeMenu();
  });

  document.addEventListener('click', (e) => {
    if (!wrap.contains(e.target)) closeMenu();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeMenu();
  });

  return wrap;
}

/**
 * Hydrate dedicated HTML surface login pages (/admin/login.html, /agent/login.html, /customer/login.html).
 */
export async function initLoginPage({
  surface = 'admin',
  fields = [],
  demoPersonas = [],
  footerAction = null,
  onSubmit
}) {
  const branding = await applyBranding();
  applyAuthBranding(branding);

  const existing = getSession();
  const params = new URLSearchParams(window.location.search);
  if (existing && !isSessionExpired(existing) && existing.surface === surface && params.get('force') !== '1') {
    await navigateToSurfaceHome(existing);
    return;
  }

  bindPasswordToggles(document);

  const form = document.getElementById('signin-form');
  const submitBtn = document.getElementById('signin-submit');
  const banner = createBannerController(document.getElementById('auth-error-banner'));
  const demoMount = document.getElementById('demo-dropdown-mount');
  const forgotBtn = document.getElementById('forgot-password-btn');

  if (forgotBtn && footerAction && typeof footerAction.onClick === 'function') {
    forgotBtn.addEventListener('click', () => footerAction.onClick());
  }

  const controllers = fields
    .map((field) => {
      const inputEl = document.getElementById(`login-${field.name}`);
      const errorEl = document.getElementById(`login-${field.name}-error`);
      if (!inputEl) return null;
      const validator = createFieldValidator(inputEl, errorEl);
      inputEl.addEventListener('input', () => {
        validator.setFieldError('');
        banner.setError('');
      });
      return { field, inputEl, setFieldError: validator.setFieldError };
    })
    .filter(Boolean);

  if (demoMount) {
    demoMount.replaceChildren(createDemoAccountDropdown({
      personas: ALL_DEMO_PERSONAS,
      onSelect: async (persona) => {
        banner.setError('');
        for (const item of controllers) item.setFieldError('');
        try {
          const session = await authService.loginAsDemo(persona.id);
          await navigateToSurfaceHome(session);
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

      let firstInvalid = null;
      const values = {};
      for (const item of controllers) {
        const val = item.inputEl.value.trim();
        values[item.field.name] = val;
        if (!val) {
          item.setFieldError(`${item.field.label} is required.`);
          if (!firstInvalid) firstInvalid = item.inputEl;
        } else {
          item.setFieldError('');
        }
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Signing in...';
      }
      try {
        const session = await onSubmit(values);
        await navigateToSurfaceHome(session);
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
