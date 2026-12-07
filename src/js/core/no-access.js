import { clearSession, getLoginRouteForSurface } from './session.js';

clearSession();

const params = new URLSearchParams(window.location.search);
const surface = params.get('surface');
const target = surface ? getLoginRouteForSurface(surface) : '/';

window.location.replace(target);
