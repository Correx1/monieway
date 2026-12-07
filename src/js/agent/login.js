import { initLoginPage } from '../core/auth-page.js';
import { authService } from '../services/auth.service.js';

initLoginPage({
  surface: 'agent',
  title: 'Agent sign in',
  subtitle: 'Field collection app',
  fields: [
    { name: 'phone', label: 'Phone number', type: 'tel', placeholder: '08031000001', attrs: { autocomplete: 'tel' } },
    { name: 'password', label: 'Password', type: 'password', placeholder: 'Enter your password', attrs: { autocomplete: 'current-password' } }
  ],
  onSubmit: ({ phone, password }) => authService.loginAgent({ phone, password })
});
