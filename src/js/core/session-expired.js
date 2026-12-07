import { clearSession, getLoginRouteForSurface } from './session.js';

clearSession();

const params = new URLSearchParams(window.location.search);
const surface = params.get('surface') || 'admin';
const next = params.get('next');
const loginBase = getLoginRouteForSurface(surface);
const loginUrl = next && next.startsWith('/') && !next.startsWith('//')
  ? `${loginBase}?next=${encodeURIComponent(next)}`
  : loginBase;

window.location.replace(loginUrl);
