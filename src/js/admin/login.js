import { initLoginPage } from '../core/auth-page.js';
import { authService } from '../services/auth.service.js';

initLoginPage({
  surface: 'admin',
  title: 'Admin sign in',
  subtitle: 'Operations and administration portal',
  fields: [
    { name: 'email', label: 'Email address', type: 'email', placeholder: 'founder@monieway.ng', attrs: { autocomplete: 'email' } },
    { name: 'password', label: 'Password', type: 'password', placeholder: 'Enter password', attrs: { autocomplete: 'current-password' } }
  ],
  onSubmit: ({ email, password }) => authService.loginStaff({ email, password })
});
