import { clearSession, getSession, isSessionExpired, setSession } from '../core/session.js';
import { flattenPermissions } from '../core/rbac.js';
import { get, getAll, insert, list, remove, update } from '../db/db.js';
import { delay, nextEntityId, publish, recordAudit, serviceError } from './service-utils.js';

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;

const SURFACE_ROUTES = {
  admin: '/admin/dashboard.html',
  agent: '/agent/index.html',
  customer: '/customer/index.html'
};

function buildSession({ user, roleId, surface, scope }) {
  const role = get('roles', roleId);
  if (!role) throw serviceError(`Role "${roleId}" does not exist.`, 'ROLE_NOT_FOUND', 404);

  const now = Date.now();
  const session = {
    id: nextEntityId('ses'),
    userId: user.id,
    name: user.name,
    user: {
      id: user.id,
      name: user.name,
      email: user.email || '',
      phone: user.phone || ''
    },
    roleId: role.id,
    roleName: role.name,
    role: {
      id: role.id,
      name: role.name,
      locked: Boolean(role.locked)
    },
    permissions: Array.isArray(role.permissions) ? [...role.permissions] : [],
    scope: scope || { type: 'all', regionIds: [] },
    surface,
    redirectTo: SURFACE_ROUTES[surface] || '/index.html',
    createdAt: new Date(now).toISOString(),
    expiresAt: new Date(now + SESSION_TTL_MS).toISOString()
  };

  insert('sessions', session);
  setSession(session);
  publish('auth:login', session);
  return session;
}

export const authService = {
  /**
   * Login staff (Founder, Manager, Accountant, custom staff) via email + password.
   */
  async loginStaff({ email, password }) {
    await delay();
    const user = getAll('users').find(
      (u) => u.email.toLowerCase() === String(email || '').trim().toLowerCase()
    );
    if (!user || user.passwordHash !== String(password || '')) {
      throw serviceError('Invalid email or password.', 'INVALID_CREDENTIALS', 401);
    }
    if (user.status === 'suspended') {
      throw serviceError('Staff account is suspended. Contact an administrator.', 'ACCOUNT_SUSPENDED', 403);
    }
    if (user.status !== 'active') {
      throw serviceError('Staff account is inactive.', 'ACCOUNT_INACTIVE', 403);
    }
    const loggedUser = update('users', user.id, { lastLoginAt: new Date().toISOString() });
    const session = buildSession({
      user: loggedUser,
      roleId: loggedUser.roleId,
      surface: 'admin',
      scope: { type: 'all', regionIds: loggedUser.regionIds || [] }
    });
    recordAudit({
      action: 'auth.login',
      entity: 'users',
      entityId: user.id,
      after: { surface: 'admin' },
      actor: { actorId: user.id, actorName: user.name }
    });
    return session;
  },

  /**
   * Login field agent via phone + PIN.
   */
  async loginAgent({ phone, pin, password }) {
    await delay();
    const normalized = String(phone || '').replace(/\s+/g, '');
    const secret = String(password ?? pin ?? '');
    const agent = getAll('agents').find((a) => a.phone === normalized);
    if (!agent || agent.pin !== secret) {
      throw serviceError('Invalid phone number or password.', 'INVALID_CREDENTIALS', 401);
    }
    if (agent.status !== 'active') {
      throw serviceError('Agent account is inactive.', 'ACCOUNT_INACTIVE', 403);
    }
    const session = buildSession({
      user: agent,
      roleId: agent.roleId || 'agent',
      surface: 'agent',
      scope: { type: 'agent', agentId: agent.id, zone: agent.zone, regionIds: [] }
    });
    recordAudit({
      action: 'auth.login',
      entity: 'agents',
      entityId: agent.id,
      after: { surface: 'agent' },
      actor: { actorId: agent.id, actorName: agent.name }
    });
    return session;
  },

  /**
   * Login customer via phone + PIN/OTP placeholder.
   */
  async loginCustomer({ phone, pin, password }) {
    await delay();
    const normalized = String(phone || '').replace(/\s+/g, '');
    const secret = String(password ?? pin ?? '');
    const customer = getAll('customers').find((c) => c.phone === normalized);
    if (!customer || customer.pin !== secret) {
      throw serviceError('Invalid phone number or password.', 'INVALID_CREDENTIALS', 401);
    }
    if (customer.status !== 'active') {
      throw serviceError('Customer account is inactive.', 'ACCOUNT_INACTIVE', 403);
    }
    return buildSession({
      user: customer,
      roleId: customer.roleId || 'customer',
      surface: 'customer',
      scope: { type: 'customer', customerId: customer.id, regionIds: [] }
    });
  },

  /**
   * One-click demo persona login ('founder' | 'manager' | 'accountant' | 'agent' | 'customer').
   */
  async loginAsDemo(persona) {
    if (persona === 'founder') return this.loginStaff({ email: 'founder@monieway.ng', password: 'demo1234' });
    if (persona === 'manager') return this.loginStaff({ email: 'manager@monieway.ng', password: 'demo1234' });
    if (persona === 'accountant') return this.loginStaff({ email: 'accountant@monieway.ng', password: 'demo1234' });
    if (persona === 'agent') return this.loginAgent({ phone: '08031000001', pin: '1234' });
    if (persona === 'customer') return this.loginCustomer({ phone: '08030001001', pin: '1234' });
    throw serviceError(`Unknown demo persona "${persona}".`, 'BAD_REQUEST', 400);
  },

  /**
   * Return current active non-expired session enriched with latest role permissions, or null.
   */
  async getCurrentSession() {
    await delay(0);
    const client = getSession();
    if (!client?.userId || isSessionExpired(client)) {
      return null;
    }
    const role = get('roles', client.roleId);
    if (!role) return null;
    const refreshed = {
      ...client,
      roleName: role.name,
      role: { id: role.id, name: role.name, locked: Boolean(role.locked) },
      permissions: Array.isArray(role.permissions) ? [...role.permissions] : []
    };
    setSession(refreshed);
    return refreshed;
  },

  /**
   * Logout current session.
   */
  async logout() {
    await delay(0);
    const current = getSession();
    if (current?.id) {
      remove('sessions', current.id);
    }
    clearSession();
    publish('auth:logout', current);
    return true;
  },

  /**
   * Change password for a staff user account.
   */
  async changePassword({ userId, currentPassword, newPassword }) {
    await delay();
    const user = get('users', userId);
    if (!user) throw serviceError('Staff account not found.', 'NOT_FOUND', 404);
    if (user.passwordHash !== String(currentPassword || '')) {
      throw serviceError('Current password is incorrect.', 'INVALID_PASSWORD', 400);
    }
    if (!newPassword || String(newPassword).length < 6) {
      throw serviceError('New password must be at least 6 characters.', 'VALIDATION_ERROR', 400);
    }
    update('users', userId, { passwordHash: String(newPassword) });
    recordAudit({
      action: 'users.password_change',
      entity: 'users',
      entityId: userId
    });
    return true;
  },

  /**
   * Change PIN for an agent or customer.
   */
  async changePin({ entityType, id, currentPin, newPin }) {
    await delay();
    const collection = entityType === 'agent' ? 'agents' : 'customers';
    const record = get(collection, id);
    if (!record) throw serviceError('Account not found.', 'NOT_FOUND', 404);
    if (record.pin !== String(currentPin || '')) {
      throw serviceError('Current PIN is incorrect.', 'INVALID_PIN', 400);
    }
    if (!/^\d{4,6}$/.test(String(newPin || ''))) {
      throw serviceError('New PIN must be 4 to 6 digits.', 'VALIDATION_ERROR', 400);
    }
    update(collection, id, { pin: String(newPin) });
    recordAudit({
      action: `${collection}.pin_change`,
      entity: collection,
      entityId: id
    });
    return true;
  },

  async listPermissions() {
    await delay();
    return getAll('permissions');
  },

  async listRoles() {
    await delay();
    return getAll('roles');
  },

  async getRole(roleId) {
    await delay();
    const role = get('roles', roleId);
    if (!role) throw serviceError('Role not found.', 'NOT_FOUND', 404);
    return role;
  },

  async createRole({ name, description = '', permissions = [] }) {
    await delay();
    if (!name || !String(name).trim()) {
      throw serviceError('Role name is required.', 'VALIDATION_ERROR', 400);
    }
    const id = String(name).trim().toLowerCase().replace(/[^a-z0-9]+/g, '_');
    if (get('roles', id)) {
      throw serviceError('A role with that name already exists.', 'DUPLICATE', 409);
    }
    const created = insert('roles', {
      id,
      name: String(name).trim(),
      description: String(description).trim(),
      locked: false,
      permissions: Array.from(new Set(permissions))
    });
    recordAudit({ action: 'roles.create', entity: 'roles', entityId: id, after: created });
    publish('roles:updated', created);
    return created;
  },

  async updateRole(roleId, patch) {
    await delay();
    const existing = get('roles', roleId);
    if (!existing) throw serviceError('Role not found.', 'NOT_FOUND', 404);
    if (existing.locked) {
      throw serviceError('Super Admin role is locked and cannot be modified.', 'LOCKED_ROLE', 403);
    }
    const updated = update('roles', roleId, {
      ...(patch.name !== undefined ? { name: String(patch.name).trim() } : {}),
      ...(patch.description !== undefined ? { description: String(patch.description).trim() } : {}),
      ...(patch.permissions !== undefined ? { permissions: Array.from(new Set(patch.permissions)) } : {})
    });
    recordAudit({ action: 'roles.update', entity: 'roles', entityId: roleId, before: existing, after: updated });
    publish('roles:updated', updated);
    return updated;
  },

  async duplicateRole(roleId, newName = '') {
    await delay();
    const source = get('roles', roleId);
    if (!source) throw serviceError('Source role not found.', 'NOT_FOUND', 404);
    const name = String(newName || `${source.name} Copy`).trim();
    const id = name.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
    if (!id || get('roles', id)) {
      throw serviceError('A role with that name already exists.', 'DUPLICATE', 409);
    }
    const permissions = source.permissions?.includes('*')
      ? flattenPermissions().map((p) => p.key)
      : [...(source.permissions || [])];
    const created = insert('roles', {
      id,
      name,
      description: source.description || '',
      locked: false,
      permissions
    });
    recordAudit({ action: 'roles.duplicate', entity: 'roles', entityId: id, before: { sourceRoleId: roleId }, after: created });
    publish('roles:updated', created);
    return created;
  },

  async deleteRole(roleId) {
    await delay();
    const existing = get('roles', roleId);
    if (!existing) throw serviceError('Role not found.', 'NOT_FOUND', 404);
    if (existing.locked) {
      throw serviceError('Super Admin role cannot be deleted.', 'LOCKED_ROLE', 403);
    }
    const usersUsing = getAll('users').some((u) => u.roleId === roleId);
    const agentsUsing = getAll('agents').some((a) => a.roleId === roleId);
    if (usersUsing || agentsUsing) {
      throw serviceError('Role is assigned to existing users and cannot be deleted.', 'ROLE_IN_USE', 409);
    }
    remove('roles', roleId);
    recordAudit({ action: 'roles.delete', entity: 'roles', entityId: roleId, before: existing });
    publish('roles:updated', { id: roleId, deleted: true });
    return true;
  },

  async listStaff(query = {}) {
    await delay();
    const res = list('users', query);
    const roleMap = new Map(getAll('roles').map((r) => [r.id, r.name]));
    res.items = res.items.map((u) => ({
      ...u,
      roleName: roleMap.get(u.roleId) || u.roleId
    }));
    return res;
  },

  async createStaff({
    name,
    email,
    phone = '',
    roleId,
    password = 'demo1234',
    avatarUrl = '',
    jobTitle = '',
    department = '',
    branch = '',
    staffCode = '',
    address = '',
    emergencyContact = '',
    notes = ''
  }) {
    await delay();
    if (!name || !email || !roleId) {
      throw serviceError('Name, email and role are required.', 'VALIDATION_ERROR', 400);
    }
    const emailLower = String(email).trim().toLowerCase();
    const existingUsers = getAll('users');
    if (existingUsers.some((u) => u.email.toLowerCase() === emailLower)) {
      throw serviceError('A staff user with this email already exists.', 'DUPLICATE', 409);
    }
    if (!get('roles', roleId)) {
      throw serviceError('Selected role does not exist.', 'NOT_FOUND', 404);
    }
    const resolvedCode = String(staffCode || '').trim()
      || `MW-STF-${String(existingUsers.length + 1).padStart(3, '0')}`;
    const created = insert('users', {
      id: nextEntityId('usr'),
      staffCode: resolvedCode,
      name: String(name).trim(),
      email: emailLower,
      phone: String(phone).trim(),
      avatarUrl: String(avatarUrl || ''),
      jobTitle: String(jobTitle || '').trim(),
      department: String(department || '').trim(),
      branch: String(branch || '').trim(),
      address: String(address || '').trim(),
      emergencyContact: String(emergencyContact || '').trim(),
      notes: String(notes || '').trim(),
      passwordHash: String(password),
      roleId,
      status: 'active',
      lastLoginAt: null,
      createdAt: new Date().toISOString().slice(0, 10)
    });
    recordAudit({ action: 'staff.create', entity: 'users', entityId: created.id, after: created });
    publish('staff:updated', created);
    return created;
  },

  async updateStaff(userId, patch) {
    await delay();
    const existing = get('users', userId);
    if (!existing) throw serviceError('Staff user not found.', 'NOT_FOUND', 404);
    if (patch.email !== undefined && String(patch.email).trim().toLowerCase() !== existing.email.toLowerCase()) {
      throw serviceError('Staff email address cannot be modified.', 'EMAIL_IMMUTABLE', 400);
    }
    if (patch.roleId !== undefined && !get('roles', patch.roleId)) {
      throw serviceError('Selected role does not exist.', 'NOT_FOUND', 404);
    }
    const cleanPatch = {};
    if (patch.name !== undefined) {
      const cleanName = String(patch.name).trim();
      if (!cleanName) throw serviceError('Full name is required.', 'VALIDATION_ERROR', 400);
      cleanPatch.name = cleanName;
    }
    if (patch.phone !== undefined) cleanPatch.phone = String(patch.phone).trim();
    if (patch.roleId !== undefined) cleanPatch.roleId = patch.roleId;
    if (patch.avatarUrl !== undefined) cleanPatch.avatarUrl = String(patch.avatarUrl || '');
    if (patch.jobTitle !== undefined) cleanPatch.jobTitle = String(patch.jobTitle).trim();
    if (patch.department !== undefined) cleanPatch.department = String(patch.department).trim();
    if (patch.branch !== undefined) cleanPatch.branch = String(patch.branch).trim();
    if (patch.staffCode !== undefined) cleanPatch.staffCode = String(patch.staffCode).trim();
    if (patch.address !== undefined) cleanPatch.address = String(patch.address).trim();
    if (patch.emergencyContact !== undefined) cleanPatch.emergencyContact = String(patch.emergencyContact).trim();
    if (patch.notes !== undefined) cleanPatch.notes = String(patch.notes).trim();

    const updated = update('users', userId, cleanPatch);
    const active = getSession();
    if (active?.userId === userId) {
      setSession({
        ...active,
        name: updated.name,
        user: {
          ...(active.user || {}),
          id: updated.id,
          name: updated.name,
          email: updated.email,
          phone: updated.phone || '',
          avatarUrl: updated.avatarUrl || ''
        }
      });
    }
    recordAudit({ action: 'staff.update', entity: 'users', entityId: userId, before: existing, after: updated });
    publish('staff:updated', updated);
    return updated;
  },

  async resetStaffPassword(userId, newPassword = 'demo1234') {
    await delay();
    const existing = get('users', userId);
    if (!existing) throw serviceError('Staff user not found.', 'NOT_FOUND', 404);
    if (!newPassword || String(newPassword).length < 6) {
      throw serviceError('Password must be at least 6 characters.', 'VALIDATION_ERROR', 400);
    }
    const updated = update('users', userId, { passwordHash: String(newPassword) });
    recordAudit({ action: 'staff.password_reset', entity: 'users', entityId: userId });
    publish('staff:updated', updated);
    return true;
  },

  async setStaffStatus(userId, status, reason = '') {
    await delay();
    if (status !== 'active' && status !== 'suspended' && status !== 'inactive') {
      throw serviceError('Invalid staff status.', 'VALIDATION_ERROR', 400);
    }
    const existing = get('users', userId);
    if (!existing) throw serviceError('Staff user not found.', 'NOT_FOUND', 404);
    const current = getSession();
    if ((status === 'inactive' || status === 'suspended') && current?.userId === userId) {
      throw serviceError(`You cannot ${status === 'suspended' ? 'suspend' : 'deactivate'} your own active account.`, 'SELF_DEACTIVATE', 409);
    }
    const cleanReason = String(reason || '').trim();
    const patch = {
      status,
      statusReason: status === 'active' ? '' : cleanReason,
      suspendedAt: status === 'suspended' ? new Date().toISOString() : null
    };
    const updated = update('users', userId, patch);
    if (status === 'suspended' || status === 'inactive') {
      for (const s of getAll('sessions')) {
        if (s.userId === userId) remove('sessions', s.id);
      }
    }
    recordAudit({
      action: status === 'suspended' ? 'staff.suspend' : 'staff.status',
      entity: 'users',
      entityId: userId,
      before: { status: existing.status },
      after: { status, ...(cleanReason ? { reason: cleanReason } : {}) }
    });
    publish('staff:updated', updated);
    return updated;
  },

  async revokeStaffSessions(userId) {
    await delay();
    const existing = get('users', userId);
    if (!existing) throw serviceError('Staff user not found.', 'NOT_FOUND', 404);
    let revokedCount = 0;
    for (const s of getAll('sessions')) {
      if (s.userId === userId) {
        remove('sessions', s.id);
        revokedCount += 1;
      }
    }
    recordAudit({
      action: 'staff.sessions_revoke',
      entity: 'users',
      entityId: userId,
      after: { revokedCount }
    });
    publish('staff:updated', existing);
    return { revokedCount };
  },

  async deleteStaff(userId) {
    await delay();
    const existing = get('users', userId);
    if (!existing) throw serviceError('Staff user not found.', 'NOT_FOUND', 404);
    const current = getSession();
    if (current?.userId === userId) {
      throw serviceError('You cannot delete your own active account.', 'SELF_DELETE', 409);
    }
    for (const s of getAll('sessions')) {
      if (s.userId === userId) remove('sessions', s.id);
    }
    remove('users', userId);
    recordAudit({
      action: 'staff.delete',
      entity: 'users',
      entityId: userId,
      before: { name: existing.name, email: existing.email, roleId: existing.roleId }
    });
    publish('staff:updated', { id: userId, deleted: true });
    return true;
  }
};
