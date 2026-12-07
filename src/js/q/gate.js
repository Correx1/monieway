/**
 * QR Gate (/q/:bookletId, or /q/index.html?id=... / #...)
 *
 * SECURITY INVARIANT: Never query or display customer, account, or booklet details here.
 *
 * PLATFORM NOTE: True native "is app installed on this device?" detection from a standard
 * browser tab is not exposed on the open web; real detection requires Android Digital
 * Asset Links / iOS Universal Links when native wrappers or hosted origin links are deployed.
 * In this frontend PWA, installed execution is detected via CSS `display-mode: standalone`
 * and iOS `navigator.standalone`.
 */

import { applyBranding, renderBrandMark } from '../core/branding.js';
import { getSession, isSessionExpired } from '../core/session.js';
import { escapeHtml } from '../core/format.js';
import { renderButton } from '../components/index.js';

export function extractQrBookletId({ pathname = '', search = '', hash = '' } = {}) {
  const params = new URLSearchParams(search || '');
  const qVal = params.get('bookletId') || params.get('id');
  if (qVal) return decodeURIComponent(qVal).trim().toUpperCase();

  const pathMatch = String(pathname || '').match(/\/q\/([^/?#]+)/i);
  if (pathMatch && pathMatch[1] && !pathMatch[1].toLowerCase().endsWith('.html')) {
    return decodeURIComponent(pathMatch[1]).trim().toUpperCase();
  }

  const hashClean = String(hash || '').replace(/^#\/?(q\/)?/i, '').trim();
  if (hashClean) return decodeURIComponent(hashClean).toUpperCase();

  return '';
}

export function isValidBookletCode(code) {
  return /^[A-Z0-9]{2,8}-\d{4}-\d{3,6}$/.test(String(code || '').trim().toUpperCase());
}

let deferredPrompt = null;
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    const installBtn = document.getElementById('qr-install-btn');
    if (installBtn) installBtn.classList.remove('hidden');
  });
}

async function initQrGate() {
  const app = document.getElementById('app');
  if (!app) return;

  const branding = await applyBranding();
  const bookletId = extractQrBookletId(window.location);

  const isStandalone = Boolean(
    window.matchMedia?.('(display-mode: standalone)').matches ||
    window.navigator?.standalone === true
  );

  // Neutral page for missing or malformed codes (no information leakage)
  if (!isValidBookletCode(bookletId)) {
    const main = document.createElement('main');
    main.className = 'min-h-screen flex items-center justify-center p-4 bg-bg';
    const box = document.createElement('div');
    box.className = 'w-full max-w-[380px] space-y-4';
    box.appendChild(renderBrandMark(branding));

    const card = document.createElement('section');
    card.className = 'card space-y-3';
    card.innerHTML = `
      <h1 class="section-title">Unrecognised link</h1>
      <p class="text-[13px] text-text-muted">This QR link cannot be opened directly. Please scan a valid printed code inside the app.</p>
    `;
    const homeLink = document.createElement('a');
    homeLink.href = '/agent/index.html';
    homeLink.className = 'btn btn-secondary w-full min-h-[44px]';
    homeLink.textContent = 'Open field app';
    card.appendChild(homeLink);

    box.appendChild(card);
    main.appendChild(box);
    app.replaceChildren(main);
    return;
  }

  const collectPath = `/agent/collect.html?bookletId=${encodeURIComponent(bookletId)}`;

  // When running as installed standalone PWA, route cleanly based on agent session
  if (isStandalone) {
    const session = getSession();
    const hasValidAgentSession = Boolean(session && !isSessionExpired(session) && session.surface === 'agent');
    if (hasValidAgentSession) {
      window.location.replace(collectPath);
    } else {
      window.location.replace(`/agent/login.html?next=${encodeURIComponent(collectPath)}`);
    }
    return;
  }

  // Browser fallback: clean install gate with zero customer/booklet details exposed
  const isIos = /iphone|ipad|ipod/i.test(window.navigator?.userAgent || '');

  const main = document.createElement('main');
  main.className = 'min-h-screen flex items-center justify-center p-4 bg-bg';

  const wrap = document.createElement('div');
  wrap.className = 'w-full max-w-[400px] space-y-4';
  wrap.appendChild(renderBrandMark(branding));

  const card = document.createElement('section');
  card.className = 'card space-y-4';
  card.innerHTML = `
    <div class="space-y-1">
      <h1 class="section-title">${escapeHtml(branding.companyName || 'MonieWay')} Field App</h1>
      <p class="text-[13px] text-text-muted">This code is used inside the agent collection app. Install or open the app on this device to continue.</p>
    </div>
  `;

  const installBtn = renderButton({
    label: `Install ${branding.companyName || 'MonieWay'} App`,
    variant: 'primary',
    className: `w-full min-h-[44px] ${deferredPrompt ? '' : 'hidden'}`,
    attrs: { id: 'qr-install-btn' },
    onClick: async () => {
      if (!deferredPrompt) return;
      deferredPrompt.prompt();
      await deferredPrompt.userChoice;
      deferredPrompt = null;
    }
  });

  const instrBox = document.createElement('div');
  instrBox.className = 'p-3 border border-border rounded-[var(--radius)] bg-surface-muted text-[13px] text-text-muted space-y-1';
  instrBox.innerHTML = isIos
    ? '<div class="font-medium text-text">Install on iPhone / iPad</div><p>Tap the Share icon in Safari, then choose <strong>Add to Home Screen</strong>.</p>'
    : '<div class="font-medium text-text">Install on this device</div><p>Use the install button when prompted, or open your browser menu and select <strong>Install app</strong>.</p>';

  const openAppLink = document.createElement('a');
  openAppLink.href = collectPath;
  openAppLink.className = 'btn btn-secondary w-full min-h-[44px]';
  openAppLink.textContent = 'Already installed? Open in Agent App';

  card.append(installBtn, instrBox, openAppLink);
  wrap.appendChild(card);
  main.appendChild(wrap);
  app.replaceChildren(main);
}

if (typeof document !== 'undefined') {
  initQrGate();
}
