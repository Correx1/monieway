import { get, getAll, list } from '../db/db.js';
import { calculateBookletInterest } from './calculations.js';
import { delay, getSettingsMap, serviceError } from './service-utils.js';

export const accountsService = {
  async list(query = {}) {
    await delay();
    const res = list('accounts', query);
    const customers = new Map(getAll('customers').map((c) => [c.id, c]));
    const booklets = getAll('booklets');

    res.items = res.items.map((acc) => {
      const cus = customers.get(acc.customerId);
      const accBooklets = booklets.filter((b) => b.accountId === acc.id);
      const totalBalance = accBooklets.reduce((s, b) => s + Number(b.balance || 0), 0);
      return {
        ...acc,
        customerName: cus?.name || 'Unknown',
        customerPhone: cus?.phone || '',
        bookletCount: accBooklets.length,
        totalBalance
      };
    });
    return res;
  },

  async getById(accountId) {
    await delay();
    const account = get('accounts', accountId);
    if (!account) throw serviceError('Account not found.', 'NOT_FOUND', 404);
    const customer = get('customers', account.customerId);
    const booklets = getAll('booklets').filter((b) => b.accountId === accountId);
    return {
      ...account,
      customer,
      booklets,
      totalBalance: booklets.reduce((s, b) => s + Number(b.balance || 0), 0)
    };
  },

  async getByCustomerId(customerId) {
    await delay();
    const account = getAll('accounts').find((a) => a.customerId === customerId);
    if (!account) throw serviceError('Account not found for customer.', 'NOT_FOUND', 404);
    return this.getById(account.id);
  },

  async getBalanceSummary(accountId) {
    await delay();
    const account = get('accounts', accountId);
    if (!account) throw serviceError('Account not found.', 'NOT_FOUND', 404);
    const settingsMap = getSettingsMap();
    const booklets = getAll('booklets').filter((b) => b.accountId === accountId);
    const allCollections = getAll('collections');

    let totalPrincipal = 0;
    let totalEarnedInterest = 0;
    const bookletPreviews = booklets.map((b) => {
      const calc = calculateBookletInterest(b, allCollections, settingsMap);
      totalPrincipal += calc.principal;
      totalEarnedInterest += calc.interestEarned;
      return {
        bookletId: b.id,
        packageId: b.packageId,
        termMonths: b.termMonths,
        status: b.status,
        ...calc
      };
    });

    return {
      accountId,
      customerId: account.customerId,
      totalPrincipal,
      totalEarnedInterest,
      booklets: bookletPreviews
    };
  }
};
