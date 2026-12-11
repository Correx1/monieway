import dayjs from 'dayjs';
import { SCHEMA_VERSION } from './schema.js';
import { flattenPermissions } from '../core/rbac.js';

function createRng(seed = 20260401) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6D2B79F5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_NAMES = [
  'Ngozi', 'Chukwuma', 'Amaka', 'Emeka', 'Ifeoma', 'Obinna', 'Chidinma', 'Uche',
  'Kelechi', 'Chisom', 'Nnamdi', 'Chioma', 'Ebele', 'Ikenna', 'Adaeze', 'Onyeka',
  'Nkechi', 'Chidi', 'Ifunanya', 'Somto', 'Ejiro', 'Oghenekaro', 'Efosa', 'Osas',
  'Blessing', 'Favour', 'Emmanuel', 'Samuel', 'Grace', 'Victoria', 'Tunde', 'Aisha',
  'Ibrahim', 'Musa', 'Umar', 'Patience', 'Josephine', 'Chinedu', 'Nonso', 'Tochukwu'
];

const LAST_NAMES = [
  'Okafor', 'Nwosu', 'Eze', 'Obi', 'Udeh', 'Okonkwo', 'Nnadi', 'Okoro',
  'Nwankwo', 'Nwachukwu', 'Onwuka', 'Anyaoku', 'Mordi', 'Ofili', 'Dike', 'Ibe',
  'Ugwu', 'Chukwu', 'Onyema', 'Azubuike', 'Ojo', 'Adeyemi', 'Bello', 'Usman',
  'Efe', 'Igho', 'Omoruyi', 'Obaseki', 'Anene', 'Nwafor'
];

const ASABA_STREETS = [
  'Nnebisi Road', 'Okpanam Road', 'Summit Road', 'Cable Point',
  'Dennis Osadebay Way', 'Anwai Road', 'Ezenei Avenue', 'Direct Labour Road',
  'Jarret Street', 'Umuagu Layout', 'Ogbeogonogo Market Line', 'Infant Jesus Road',
  'DBS Junction', 'Bonsaac Estate', 'Core Area 2', 'Okwe Layout',
  'Koka Junction', 'West End', 'Umuonaje Quarters', 'Akpako Street'
];

const KIN_RELATIONS = ['Spouse', 'Sibling', 'Parent', 'Child', 'Cousin'];

function buildPermissions() {
  return flattenPermissions();
}

function buildSettings(today = dayjs()) {
  const initialUpdatedAt = today.subtract(30, 'day').toISOString();
  const initialUpdatedBy = 'Adaora Nwosu';

  const groups = [
    {
      key: 'company',
      value: {
        name: 'MonieWay Micro-Savings',
        city: 'Asaba',
        state: 'Delta State',
        country: 'Nigeria',
        phone: '0803 555 0100',
        email: 'hello@monieway.ng',
        supportPhone: '0803 555 0199',
        supportEmail: 'support@monieway.ng',
        address: '42 Nnebisi Road, Asaba, Delta State',
        workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        currencySymbol: '₦',
        currencyCode: 'NGN',
        currencyFormat: '₦#,##0',
        dateFormat: 'DD MMM YYYY',
        timezone: 'Africa/Lagos',
        receiptFooter: 'Keep your stamped physical booklet as proof of daily collection.'
      }
    },
    {
      key: 'branding',
      value: {
        companyName: 'MonieWay',
        logoUrl: '/logo.png',
        accentColor: '#14532D',
        accentHover: '#0F3F22',
        accentContrast: '#FFFFFF',
        receiptFooter: 'Keep your stamped physical booklet as proof of daily collection.'
      }
    },
    {
      key: 'terms',
      value: {
        earlyWithdrawalForfeitsInterest: true,
        earlyWithdrawalRule: 'forfeit_all',
        earlyWithdrawalPartialPercent: null,
        items: [
          { months: 3, label: '3 months', defaultInterestPercent: 0, active: true, note: 'Principal only, no interest' },
          { months: 6, label: '6 months', defaultInterestPercent: 5, active: true, note: 'Entry interest tier' },
          { months: 9, label: '9 months', defaultInterestPercent: 7, active: true, note: 'Mid tier' },
          { months: 12, label: '12 months', defaultInterestPercent: 10, active: true, note: 'Top tier' }
        ]
      }
    },
    {
      key: 'packages',
      value: [
        {
          id: 'daily_basic',
          name: 'Daily Basic',
          category: 'Core',
          description: 'Standard daily ajo-style collection. Any amount, any term.',
          active: true,
          minDailyAmount: 200,
          maxDailyAmount: null,
          dailyCeiling: null,
          recalculateOnMissedDays: null,
          maxMembers: null,
          separateBookletsPerMember: null,
          allowedTerms: [3, 6, 9, 12]
        },
        {
          id: 'target_save',
          name: 'Target Save',
          category: 'Goal-based',
          description: 'Customer sets a target amount and deadline; daily amount is calculated to hit it.',
          active: true,
          minDailyAmount: 500,
          maxDailyAmount: null,
          dailyCeiling: null,
          recalculateOnMissedDays: false,
          maxMembers: null,
          separateBookletsPerMember: null,
          allowedTerms: [3, 6, 9, 12]
        },
        {
          id: 'group_save',
          name: 'Family/Group Save',
          category: 'Group',
          description: 'Multiple family or trade-group members save under one collection visit.',
          active: true,
          minDailyAmount: 500,
          maxDailyAmount: null,
          dailyCeiling: null,
          recalculateOnMissedDays: null,
          maxMembers: null,
          separateBookletsPerMember: null,
          allowedTerms: [3, 6, 9, 12]
        },
        {
          id: 'business_float',
          name: 'Business Float',
          category: 'Trader-focused',
          description: 'Small daily float saved from shop till with higher daily ceiling.',
          active: true,
          minDailyAmount: 1000,
          maxDailyAmount: null,
          dailyCeiling: null,
          recalculateOnMissedDays: null,
          maxMembers: null,
          separateBookletsPerMember: null,
          allowedTerms: [3, 6, 9, 12]
        }
      ]
    },
    {
      key: 'interestMatrix',
      value: {
        basis: 'final_principal_at_maturity',
        overrides: {
          daily_basic: { inherit: true, rates: {} },
          target_save: { inherit: false, rates: { 3: 0, 6: 6, 9: 8, 12: 11 } },
          group_save: { inherit: true, rates: {} },
          business_float: { inherit: false, rates: { 3: 0, 6: 4, 9: 6, 12: 9 } }
        }
      }
    },
    {
      key: 'commission',
      value: {
        defaultModel: 'percentage',
        ratePercent: 2.5,
        flatPerDay: 0,
        flatPerNewCustomer: 500,
        salaryAmount: 0,
        payoutFrequency: 'monthly',
        tiers: [
          { min: 0, max: 150000, ratePercent: 2.0 },
          { min: 150001, max: 99999999, ratePercent: 3.0 }
        ],
        agentOverrides: {
          'agt-2': { model: 'percentage', ratePercent: 3.0 }
        },
        roleOverrides: {}
      }
    },
    {
      key: 'collectionRules',
      value: {
        defaultAgentDailyTarget: 175000,
        agentTargetMin: 150000,
        agentTargetMax: 200000,
        minAmount: 200,
        maxAmount: 500000,
        allowedEditWindowHours: null,
        requireStampNote: false,
        warnDuplicateSameDay: true,
        requireApprovalForEditOrReversal: true,
        allowBackdatedAdminEntry: true
      }
    },
    {
      key: 'reconciliationRules',
      value: {
        toleranceAmount: 0,
        shortfallHandling: 'flag_only',
        allowAgentDebtTracking: false,
        lockAfterReconcile: false,
        autoLockAfterDays: null
      }
    },
    {
      key: 'deposits',
      value: {
        recordingMethod: 'manual_entry',
        bankName: 'Zenith Bank',
        accountName: 'MonieWay Collection Account',
        accountNumber: '1014882910',
        requireSlipUpload: false
      }
    },
    {
      key: 'withdrawalRules',
      value: {
        approverPermission: 'withdrawals.approve',
        enabledForCustomerPortal: true,
        payoutChannels: ['cash', 'transfer'],
        payoutChannel: 'transfer',
        feeType: 'none',
        feeValue: 0,
        minNoticeDays: null,
        requireManagerApproval: true
      }
    },
    {
      key: 'continuityRules',
      value: {
        missedDaysForBreak: 3,
        graceDaysPerMonth: 2,
        breakResetsInterest: true,
        breakResetsGrant: true,
        customerPortalDefinition: 'Continuous saving means making regular daily collections on working days without exceeding the allowed consecutive missed days or monthly grace allowance.'
      }
    },
    {
      key: 'grantPolicy',
      value: {
        enabled: true,
        profitSharePercent: 5,
        minContinuousMonths: 6,
        requireContinuity: true,
        reviewFrequency: 'monthly',
        estimatedMonthlyProfit: 1800000,
        policySummary: 'Customers who save continuously for at least 6 months may apply for a profit-funded Grant. Use of funds is entirely open.',
        reviewProcessText: 'Applications are reviewed at the close of each cycle by the Founder against continuous saving history and available grant pool funds.',
        applicationFields: [
          { key: 'purpose', label: 'Purpose of grant', type: 'textarea', required: true },
          { key: 'requestedAmount', label: 'Requested amount (NGN)', type: 'money', required: true },
          { key: 'notes', label: 'Additional details', type: 'textarea', required: false }
        ]
      }
    },
    {
      key: 'bookletNumbering',
      value: {
        prefix: 'MW',
        year: '2026',
        padLength: 4,
        separator: '-',
        nextSequence: 201
      }
    },
    {
      key: 'labels',
      value: {
        savings: 'Savings',
        interest: 'Interest',
        grant: 'Grant',
        booklet: 'Booklet',
        agent: 'Agent',
        collection: 'Collection'
      }
    }
  ];

  return groups.map((g) => ({
    ...g,
    updatedBy: initialUpdatedBy,
    updatedAt: initialUpdatedAt
  }));
}

function buildRoles() {
  return [
    {
      id: 'super_admin',
      name: 'Founder (Super Admin)',
      description: 'Full access across every module, approvals, grants, roles and settings.',
      locked: true,
      permissions: ['*']
    },
    {
      id: 'manager',
      name: 'Manager (Supervisor)',
      description: 'Oversees field agents, approves reversals/withdrawals and reconciles daily deposits.',
      locked: false,
      permissions: [
        'dashboard.view',
        'dashboard.portfolio.view',
        'customers.view',
        'customers.create',
        'customers.edit',
        'customers.reassign',
        'customers.pin.reset',
        'accounts.view',
        'booklets.view',
        'booklets.batch.assign',
        'booklets.assign',
        'booklets.qr.print',
        'agents.view',
        'agents.edit',
        'agents.pin.reset',
        'collections.view',
        'collections.create',
        'collections.reverse.approve',
        'reconciliation.view',
        'reconciliation.deposit.record',
        'reconciliation.resolve',
        'reconciliation.lock',
        'withdrawals.view',
        'withdrawals.create',
        'withdrawals.approve',
        'withdrawals.payout',
        'grants.view',
        'reports.view',
        'reports.export',
        'reports.daily_collections.view',
        'reports.agent_performance.view',
        'reports.package_term.view',
        'reports.deposits_variances.view',
        'reports.savings_portfolio.view',
        'reports.upcoming_maturities.view',
        'reports.withdrawals.view',
        'reports.commission_statement.view',
        'reports.customer_growth.view',
        'notifications.view',
        'issues.view',
        'issues.manage',
        'settings.view',
        'settings.general.view',
        'settings.branding.view',
        'settings.labels.view'
      ]
    },
    {
      id: 'accountant',
      name: 'Accountant',
      description: 'Read-focused finance oversight, reconciliation review and reporting.',
      locked: false,
      permissions: [
        'dashboard.view',
        'dashboard.portfolio.view',
        'customers.view',
        'accounts.view',
        'booklets.view',
        'collections.view',
        'reconciliation.view',
        'withdrawals.view',
        'reports.view',
        'reports.export',
        'reports.daily_collections.view',
        'reports.agent_performance.view',
        'reports.package_term.view',
        'reports.deposits_variances.view',
        'reports.savings_portfolio.view',
        'reports.upcoming_maturities.view',
        'reports.interest_liability.view',
        'reports.withdrawals.view',
        'reports.commission_statement.view',
        'reports.grant_pool.view',
        'reports.customer_growth.view',
        'audit.view',
        'settings.view',
        'settings.general.view'
      ]
    },
    {
      id: 'agent',
      name: 'Field Agent',
      description: 'Mobile PWA access for QR scanning, collections, onboarding and deposit entry.',
      locked: false,
      permissions: [
        'agent_app.access',
        'agent_app.onboard',
        'agent_app.adjust.request',
        'agent_app.earnings.view',
        'customers.view',
        'customers.create',
        'booklets.view',
        'booklets.assign',
        'collections.view',
        'collections.create',
        'collections.adjust.request',
        'reconciliation.deposit.record'
      ]
    },
    {
      id: 'customer',
      name: 'Customer',
      description: 'Customer portal access for viewing booklets, requesting withdrawals and applying for grants.',
      locked: false,
      permissions: [
        'customer_portal.access',
        'customer_portal.interest.view',
        'customer_portal.withdrawal.request',
        'customer_portal.grant.apply'
      ]
    }
  ];
}

/**
 * Generate a deterministic MonieWay demo database anchored to today's date.
 * @param {Date|string} [anchorDate]
 */
export function createSeedData(anchorDate = new Date()) {
  const rng = createRng(20260401);
  const randInt = (min, max) => Math.floor(rng() * (max - min + 1)) + min;
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];

  const today = dayjs(anchorDate).startOf('day');
  const todayStr = today.format('YYYY-MM-DD');

  const permissions = buildPermissions();
  const settings = buildSettings(today);
  const roles = buildRoles();

  const users = [
    {
      id: 'usr-1',
      staffCode: 'MW-STF-001',
      name: 'Adaora Nwosu',
      email: 'founder@monieway.ng',
      phone: '08030000001',
      avatarUrl: '',
      jobTitle: 'Founder & CEO',
      department: 'Executive',
      branch: 'Asaba HQ — Nnebisi Road',
      address: '14 Summit Road, Asaba',
      emergencyContact: 'Chinedu Nwosu · 0803 111 0001',
      notes: '',
      passwordHash: 'demo1234',
      roleId: 'super_admin',
      status: 'active',
      lastLoginAt: today.subtract(1, 'day').hour(9).toISOString(),
      createdAt: today.subtract(270, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'usr-2',
      staffCode: 'MW-STF-002',
      name: 'Chukwudi Okafor',
      email: 'manager@monieway.ng',
      phone: '08030000002',
      avatarUrl: '',
      jobTitle: 'Operations Manager',
      department: 'Field Operations',
      branch: 'Asaba HQ — Nnebisi Road',
      address: '28 Okpanam Road, Asaba',
      emergencyContact: 'Amaka Okafor · 0803 111 0002',
      notes: '',
      passwordHash: 'demo1234',
      roleId: 'manager',
      status: 'active',
      lastLoginAt: today.subtract(1, 'day').hour(16).toISOString(),
      createdAt: today.subtract(260, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'usr-3',
      staffCode: 'MW-STF-003',
      name: 'Ngozi Eze',
      email: 'accountant@monieway.ng',
      phone: '08030000003',
      avatarUrl: '',
      jobTitle: 'Senior Accountant',
      department: 'Finance & Accounts',
      branch: 'Asaba HQ — Nnebisi Road',
      address: '9 DBS Junction, Asaba',
      emergencyContact: 'Emeka Eze · 0803 111 0003',
      notes: '',
      passwordHash: 'demo1234',
      roleId: 'accountant',
      status: 'active',
      lastLoginAt: today.subtract(3, 'day').hour(11).toISOString(),
      createdAt: today.subtract(200, 'day').format('YYYY-MM-DD')
    }
  ];

  const agents = [
    {
      id: 'agt-1',
      name: 'Chinedu Eze',
      phone: '08031000001',
      pin: '1234',
      zone: 'Cable Point & Ogbeogonogo',
      dailyTarget: 175000,
      roleId: 'agent',
      status: 'active',
      commissionOverride: null,
      createdAt: today.subtract(250, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'agt-2',
      name: 'Blessing Okoro',
      phone: '08031000002',
      pin: '1234',
      zone: 'Okpanam Road & Bonsaac',
      dailyTarget: 185000,
      roleId: 'agent',
      status: 'active',
      commissionOverride: { model: 'percentage', ratePercent: 3.0 },
      createdAt: today.subtract(245, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'agt-3',
      name: 'Ibrahim Musa',
      phone: '08031000003',
      pin: '1234',
      zone: 'Summit Road & Core Area',
      dailyTarget: 160000,
      roleId: 'agent',
      status: 'active',
      commissionOverride: null,
      createdAt: today.subtract(230, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'agt-4',
      name: 'Grace Nwankwo',
      phone: '08031000004',
      pin: '1234',
      zone: 'DBS Junction & Anwai',
      dailyTarget: 170000,
      roleId: 'agent',
      status: 'active',
      commissionOverride: null,
      createdAt: today.subtract(220, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'agt-5',
      name: 'Kelechi Obi',
      phone: '08031000005',
      pin: '1234',
      zone: 'Nnebisi Road & West End',
      dailyTarget: 180000,
      roleId: 'agent',
      status: 'active',
      commissionOverride: null,
      createdAt: today.subtract(210, 'day').format('YYYY-MM-DD')
    }
  ];

  // 120 customers + 120 accounts
  const customers = [];
  const accounts = [];
  const usedPhones = new Set(agents.map((a) => a.phone));
  const phonePrefixes = ['0803', '0806', '0813', '0805', '0703', '0802', '0903'];

  for (let i = 1; i <= 120; i += 1) {
    const id = `cus-${String(i).padStart(3, '0')}`;
    const agent = agents[(i - 1) % agents.length];
    const first = i === 1 ? 'Ngozi' : pick(FIRST_NAMES);
    const last = i === 1 ? 'Okafor' : pick(LAST_NAMES);

    let phone;
    if (i === 1) {
      phone = '08030001001';
    } else {
      do {
        phone = `${pick(phonePrefixes)}${randInt(1000000, 9999999)}`;
      } while (usedPhones.has(phone));
    }
    usedPhones.add(phone);

    const createdDaysAgo = i <= 25 ? randInt(200, 260) : randInt(20, 180);
    customers.push({
      id,
      name: `${first} ${last}`,
      phone,
      pin: '1234',
      address: `${randInt(1, 148)} ${pick(ASABA_STREETS)}, Asaba`,
      idType: pick(['NIN Slip', 'Voter Card', 'National ID', 'Driver Licence']),
      idNumber: `DLT-${randInt(100000, 999999)}`,
      bvnNin: `${randInt(22000000000, 22999999999)}`,
      photoUrl: '',
      nextOfKin: {
        name: `${pick(FIRST_NAMES)} ${last}`,
        phone: `${pick(phonePrefixes)}${randInt(1000000, 9999999)}`,
        relationship: pick(KIN_RELATIONS)
      },
      agentId: agent.id,
      roleId: 'customer',
      status: i > 116 ? 'inactive' : 'active',
      createdAt: today.subtract(createdDaysAgo, 'day').format('YYYY-MM-DD')
    });

    accounts.push({
      id: `acc-${String(i).padStart(3, '0')}`,
      customerId: id,
      status: i > 116 ? 'inactive' : 'active',
      createdAt: today.subtract(createdDaysAgo, 'day').format('YYYY-MM-DD')
    });
  }

  // 4 batches of 50 booklets = 200 booklets (MW-2026-0001 .. MW-2026-0200)
  const bookletBatches = [
    {
      id: 'bat-1',
      prefix: 'MW-2026',
      startNumber: 1,
      endNumber: 50,
      count: 50,
      assignedAgentId: 'agt-1',
      createdAt: today.subtract(250, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'bat-2',
      prefix: 'MW-2026',
      startNumber: 51,
      endNumber: 100,
      count: 50,
      assignedAgentId: 'agt-2',
      createdAt: today.subtract(200, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'bat-3',
      prefix: 'MW-2026',
      startNumber: 101,
      endNumber: 150,
      count: 50,
      assignedAgentId: 'agt-3',
      createdAt: today.subtract(120, 'day').format('YYYY-MM-DD')
    },
    {
      id: 'bat-4',
      prefix: 'MW-2026',
      startNumber: 151,
      endNumber: 200,
      count: 50,
      assignedAgentId: 'agt-4',
      createdAt: today.subtract(45, 'day').format('YYYY-MM-DD')
    }
  ];

  const packageIds = ['daily_basic', 'target_save', 'group_save', 'business_float'];
  const terms = [3, 6, 9, 12];
  const booklets = [];

  for (let seq = 1; seq <= 200; seq += 1) {
    const id = `MW-2026-${String(seq).padStart(4, '0')}`;
    const batchIndex = Math.floor((seq - 1) / 50);
    const batch = bookletBatches[batchIndex];

    // 170 assigned booklets, 30 unused
    if (seq > 170) {
      const stockAgent = agents[(seq - 1) % agents.length];
      booklets.push({
        id,
        batchId: batch.id,
        accountId: null,
        customerId: null,
        assignedAgentId: stockAgent.id,
        packageId: null,
        termMonths: null,
        startDate: null,
        maturityDate: null,
        dailyAmount: null,
        targetGoal: null,
        members: [],
        balance: 0,
        status: 'unused'
      });
      continue;
    }

    // First 120 booklets map 1..120 to customers; 121..170 give top 50 customers a 2nd/3rd booklet
    const customerIdx = seq <= 120 ? seq - 1 : ((seq - 121) % 50);
    const customer = customers[customerIdx];
    const account = accounts[customerIdx];

    let packageId = packageIds[(seq - 1) % packageIds.length];
    let termMonths = terms[(seq - 1) % terms.length];
    let startDateObj;
    let status = 'active';

    // Booklets 1..20: started 7..9 months ago on 9/12m terms -> active & continuous (Grant eligible)
    if (seq <= 20) {
      termMonths = seq % 2 === 0 ? 12 : 9;
      startDateObj = today.subtract(randInt(205, 245), 'day');
      if (seq === 1) packageId = 'daily_basic';
    } else if (seq <= 28) {
      // Matured booklets (started 3m or 6m ago + a few days)
      termMonths = seq <= 24 ? 3 : 6;
      startDateObj = today.subtract(termMonths * 30 + randInt(5, 18), 'day');
      status = 'matured';
    } else if (seq <= 32) {
      // Closed/withdrawn historical booklets
      termMonths = 3;
      startDateObj = today.subtract(125, 'day');
      status = 'withdrawn';
    } else {
      startDateObj = today.subtract(randInt(25, 115), 'day');
    }

    const startDate = startDateObj.format('YYYY-MM-DD');
    const maturityDate = startDateObj.add(termMonths, 'month').format('YYYY-MM-DD');
    const dailyAmount = packageId === 'business_float'
      ? pick([5000, 10000, 15000, 20000])
      : packageId === 'group_save'
        ? pick([4000, 6000, 8000])
        : pick([1000, 2000, 3000, 5000]);

    const targetGoal = packageId === 'target_save'
      ? {
          title: pick(['Shop rent renewal', 'School fees', 'Generator purchase', 'Stock restock']),
          targetAmount: dailyAmount * termMonths * 26
        }
      : null;

    const members = packageId === 'group_save'
      ? [
          { name: customer.name, sharePercent: 50 },
          { name: `${pick(FIRST_NAMES)} ${customer.name.split(' ')[1]}`, sharePercent: 50 }
        ]
      : [];

    booklets.push({
      id,
      batchId: batch.id,
      accountId: account.id,
      customerId: customer.id,
      assignedAgentId: customer.agentId,
      packageId,
      termMonths,
      startDate,
      maturityDate,
      dailyAmount,
      targetGoal,
      members,
      balance: 0,
      status
    });
  }

  // Group active/matured booklets by agent to generate ~90 days of realistic collections
  const activeBookletsByAgent = new Map(agents.map((a) => [a.id, []]));
  const bookletMap = new Map(booklets.map((b) => [b.id, b]));
  for (const b of booklets) {
    if (b.status === 'active' || b.status === 'matured') {
      activeBookletsByAgent.get(b.assignedAgentId)?.push(b);
    }
  }

  // Add older continuous history markers for Grant-eligible booklets (1..20)
  // plus ~90 calendar days of daily working-day collections hitting ₦150k-₦200k per agent/day.
  const collections = [];
  let colSeq = 1;

  // Older history (days 90..250) for booklets 1..20: consistent working-day attendance so continuity is unbroken
  for (let seq = 1; seq <= 20; seq += 1) {
    const b = booklets[seq - 1];
    for (let d = 250; d >= 90; d -= 1) {
      const dt = today.subtract(d, 'day');
      if (dt.day() === 0) continue; // Skip Sunday
      if (dt.format('YYYY-MM-DD') < b.startDate) continue;
      if ((d + seq) % 18 === 0) continue; // Occasional single skipped day within grace limit
      const amt = b.dailyAmount;
      b.balance += amt;
      collections.push({
        id: `col-${String(colSeq++).padStart(5, '0')}`,
        bookletId: b.id,
        customerId: b.customerId,
        agentId: b.assignedAgentId,
        amount: amt,
        date: dt.format('YYYY-MM-DD'),
        timestamp: dt.hour(10).minute(15).second(0).toISOString(),
        status: 'posted',
        syncState: 'synced'
      });
    }
  }

  // Recent 90 calendar days (Mon-Sat): each agent visits ~16-20 booklets/day totaling ₦152k-₦198k/day
  const agentDailyTotals = new Map(); // `${agentId}|${date}` -> total

  for (let daysAgo = 89; daysAgo >= 0; daysAgo -= 1) {
    const dt = today.subtract(daysAgo, 'day');
    if (dt.day() === 0) continue; // Sunday non-working day
    const dateStr = dt.format('YYYY-MM-DD');

    for (const agent of agents) {
      const pool = activeBookletsByAgent.get(agent.id) || [];
      if (pool.length === 0) continue;

      const targetToday = randInt(154000, 196000);
      let runningDay = 0;
      const visitedToday = new Set();

      // Prioritise Grant-eligible booklets (1..20) almost every working day for clean continuity
      for (const b of pool) {
        const seqNum = Number(b.id.split('-')[2]);
        if (seqNum <= 20 && b.startDate <= dateStr) {
          const amt = b.dailyAmount;
          visitedToday.add(b.id);
          runningDay += amt;
          b.balance += amt;
          collections.push({
            id: `col-${String(colSeq++).padStart(5, '0')}`,
            bookletId: b.id,
            customerId: b.customerId,
            agentId: agent.id,
            amount: amt,
            date: dateStr,
            timestamp: dt.hour(randInt(8, 16)).minute(randInt(0, 59)).second(0).toISOString(),
            status: 'posted',
            syncState: 'synced'
          });
        }
      }

      // Fill remaining daily target up to ₦154k-₦196k from the agent's pool
      let safety = 0;
      while (runningDay < targetToday && visitedToday.size < pool.length && safety < 60) {
        safety += 1;
        const b = pool[Math.floor(rng() * pool.length)];
        if (visitedToday.has(b.id)) continue;
        visitedToday.add(b.id);

        const remaining = targetToday - runningDay;
        let amt = b.dailyAmount;
        if (amt < 5000 && remaining > 40000) {
          amt = pick([5000, 8000, 10000, 12000]);
        }
        if (amt > remaining && remaining >= 2000) {
          amt = Math.floor(remaining / 500) * 500;
        }
        if (amt <= 0) continue;

        runningDay += amt;
        b.balance += amt;
        collections.push({
          id: `col-${String(colSeq++).padStart(5, '0')}`,
          bookletId: b.id,
          customerId: b.customerId,
          agentId: agent.id,
          amount: amt,
          date: dateStr,
          timestamp: dt.hour(randInt(8, 17)).minute(randInt(0, 59)).second(0).toISOString(),
          status: 'posted',
          syncState: 'synced'
        });
      }

      agentDailyTotals.set(`${agent.id}|${dateStr}`, runningDay);
    }
  }

  // Mark 2 sample older collections as reversed (never deleted) + create adjustment records
  const collectionAdjustments = [];
  const sampleForReversal = collections.slice(-45, -43);
  sampleForReversal.forEach((col, idx) => {
    const origAmount = col.amount;
    col.status = 'reversed';
    const b = bookletMap.get(col.bookletId);
    if (b) b.balance = Math.max(0, b.balance - origAmount);
    collectionAdjustments.push({
      id: `adj-${idx + 1}`,
      collectionId: col.id,
      bookletId: col.bookletId,
      agentId: col.agentId,
      type: 'reversal',
      originalAmount: origAmount,
      newAmount: 0,
      reason: idx === 0 ? 'Duplicate cash entry reported by customer' : 'Wrong booklet scanned on initial visit',
      status: 'approved',
      requestedBy: col.agentId,
      decidedBy: 'usr-2',
      createdAt: col.timestamp,
      decidedAt: dayjs(col.timestamp).add(2, 'hour').toISOString()
    });
    const key = `${col.agentId}|${col.date}`;
    if (agentDailyTotals.has(key)) {
      agentDailyTotals.set(key, Math.max(0, agentDailyTotals.get(key) - origAmount));
    }
  });

  // Add 2 pending adjustment requests and 2 declined
  const pendingTargets = collections.slice(-12, -8);
  pendingTargets.forEach((col, idx) => {
    const isPending = idx < 2;
    if (isPending) col.status = 'pending-adjustment';
    collectionAdjustments.push({
      id: `adj-${idx + 3}`,
      collectionId: col.id,
      bookletId: col.bookletId,
      agentId: col.agentId,
      type: 'edit',
      originalAmount: col.amount,
      newAmount: col.amount + (idx % 2 === 0 ? 1000 : -500),
      reason: isPending ? 'Customer handed extra note after receipt' : 'Unverified amount change request',
      status: isPending ? 'pending' : 'declined',
      requestedBy: col.agentId,
      decidedBy: isPending ? null : 'usr-2',
      createdAt: col.timestamp,
      decidedAt: isPending ? null : dayjs(col.timestamp).add(3, 'hour').toISOString()
    });
  });

  // Deposits & reconciliations for the last 30 working days, with deliberate shortfalls and 1 excess
  const deposits = [];
  const reconciliations = [];
  let depSeq = 1;
  let recSeq = 1;
  let workingDayIdx = 0;

  for (let daysAgo = 34; daysAgo >= 0; daysAgo -= 1) {
    const dt = today.subtract(daysAgo, 'day');
    if (dt.day() === 0) continue;
    const dateStr = dt.format('YYYY-MM-DD');
    workingDayIdx += 1;

    for (const agent of agents) {
      const expectedTotal = agentDailyTotals.get(`${agent.id}|${dateStr}`) || 0;
      if (expectedTotal === 0) continue;

      const isToday = dateStr === todayStr;
      if (isToday) {
        reconciliations.push({
          id: `rec-${String(recSeq++).padStart(4, '0')}`,
          agentId: agent.id,
          date: dateStr,
          expectedTotal,
          depositedAmount: 0,
          depositId: null,
          variance: -expectedTotal,
          status: 'pending',
          locked: false,
          resolutionNote: '',
          resolvedBy: null
        });
        continue;
      }

      let depositedAmount = expectedTotal;
      let status = 'matched';
      let resolutionNote = 'Matched bank deposit';

      if (workingDayIdx === 5 && agent.id === 'agt-1') {
        depositedAmount = expectedTotal - 4500;
        status = 'shortfall';
        resolutionNote = 'Agent reported change shortage; pending follow-up';
      } else if (workingDayIdx === 10 && agent.id === 'agt-3') {
        depositedAmount = expectedTotal - 8000;
        status = 'shortfall';
        resolutionNote = 'POS transfer delayed; flagged for review';
      } else if (workingDayIdx === 16 && agent.id === 'agt-4') {
        depositedAmount = expectedTotal - 2500;
        status = 'shortfall';
        resolutionNote = 'Counting discrepancy noted at deposit';
      } else if (workingDayIdx === 8 && agent.id === 'agt-2') {
        depositedAmount = expectedTotal + 3000;
        status = 'excess';
        resolutionNote = 'Included prior day unlogged cash';
      }

      const depId = `dep-${String(depSeq++).padStart(4, '0')}`;
      deposits.push({
        id: depId,
        agentId: agent.id,
        date: dateStr,
        amount: depositedAmount,
        reference: `ZEN-${dateStr.replace(/-/g, '')}-${agent.id.toUpperCase()}`,
        slipUrl: '',
        recordedBy: agent.id,
        createdAt: dt.hour(18).minute(10).toISOString()
      });

      reconciliations.push({
        id: `rec-${String(recSeq++).padStart(4, '0')}`,
        agentId: agent.id,
        date: dateStr,
        expectedTotal,
        depositedAmount,
        depositId: depId,
        variance: depositedAmount - expectedTotal,
        status,
        locked: daysAgo > 2 && status === 'matched',
        resolutionNote,
        resolvedBy: status === 'matched' ? 'usr-2' : null
      });
    }
  }

  // Withdrawals (pending matured, pending early, approved, paid, declined)
  const withdrawals = [];
  const maturedBooklets = booklets.filter((b) => b.status === 'matured');
  const activeForEarly = booklets.filter((b) => b.status === 'active' && Number(b.id.split('-')[2]) > 35);

  maturedBooklets.slice(0, 4).forEach((b, idx) => {
    const rate = b.termMonths === 6 ? 5 : 0;
    const interest = Math.round((b.balance * rate) / 100);
    const status = idx < 2 ? 'pending' : idx === 2 ? 'approved' : 'paid';
    withdrawals.push({
      id: `wdr-${String(idx + 1).padStart(3, '0')}`,
      bookletId: b.id,
      customerId: b.customerId,
      type: 'matured',
      principal: b.balance,
      interestEarned: interest,
      interestForfeited: 0,
      fee: 0,
      payable: b.balance + interest,
      channel: 'transfer',
      payoutReference: status === 'paid' ? `TRF-2026-${1000 + idx}` : '',
      status,
      requestedBy: b.customerId,
      decidedBy: status === 'pending' ? null : 'usr-2',
      createdAt: today.subtract(idx + 1, 'day').toISOString()
    });
  });

  activeForEarly.slice(0, 6).forEach((b, idx) => {
    const potentialInterest = Math.round((b.balance * 5) / 100);
    const statuses = ['pending', 'pending', 'approved', 'paid', 'paid', 'declined'];
    const status = statuses[idx];
    withdrawals.push({
      id: `wdr-${String(idx + 5).padStart(3, '0')}`,
      bookletId: b.id,
      customerId: b.customerId,
      type: 'early',
      principal: b.balance,
      interestEarned: 0,
      interestForfeited: potentialInterest,
      fee: 0,
      payable: b.balance,
      channel: idx % 2 === 0 ? 'transfer' : 'cash',
      payoutReference: status === 'paid' ? `PAY-2026-${2000 + idx}` : '',
      status,
      requestedBy: b.customerId,
      decidedBy: status === 'pending' ? null : 'usr-2',
      createdAt: today.subtract(idx + 2, 'day').toISOString()
    });
  });

  // Grants cycle + 6 grant applications spanning all lifecycle stages
  const grants = [
    {
      id: 'grn-2026-q4',
      cycleLabel: '2026 Cycle 4',
      profitSharePercent: 5,
      poolAmount: 450000,
      disbursedAmount: 90000,
      status: 'active',
      createdAt: today.subtract(30, 'day').format('YYYY-MM-DD')
    }
  ];

  const grantBlueprints = [
    {
      status: 'pending',
      category: 'Inventory & working capital',
      title: 'Expand dry-goods wholesale stall at Ogbeogonogo',
      purpose: 'Increase bulk wholesale stock of rice, groundnut oil, and packaged staples at Ogbeogonogo Market Stall 42 to eliminate weekly stockouts.',
      impactSummary: 'Projected +28% weekly turnover and consistent ₦4,000 daily savings deposit capacity.',
      timelineDays: 30,
      requestedAmount: 50000,
      approvedAmount: 0,
      budgetItems: [
        { item: 'Bulk rice & cooking oil wholesale bales', amount: 34000 },
        { item: 'Display shelving & weighing scale', amount: 11000 },
        { item: 'Market haulage & storage sacks', amount: 5000 }
      ]
    },
    {
      status: 'screening',
      category: 'Equipment & machinery',
      title: 'Acquire industrial overlock sewing machine',
      purpose: 'Replace manual treadle unit with a heavy-duty industrial overlock sewing machine at Okpanam Tailoring Workshop to fulfil school uniform contracts.',
      impactSummary: 'Doubles daily garment finishing output from 6 to 14 pieces and adds 1 apprentice role.',
      timelineDays: 45,
      requestedAmount: 65000,
      approvedAmount: 0,
      budgetItems: [
        { item: 'Industrial 4-thread overlock machine', amount: 52000 },
        { item: 'Servo motor stabilizer & spares kit', amount: 9000 },
        { item: 'Workshop installation & wiring', amount: 4000 }
      ]
    },
    {
      status: 'committee_review',
      category: 'Agribusiness & cold-chain',
      title: 'Upgrade dual-compartment cold-room freezer unit',
      purpose: 'Add a high-efficiency solar-assisted deep freezer to preserve fresh frozen fish & poultry stock through grid outages at Summit Road depot.',
      impactSummary: 'Cuts spoilage loss by 80% and increases chilled inventory holding capacity by 120 kg.',
      timelineDays: 60,
      requestedAmount: 85000,
      approvedAmount: 0,
      budgetItems: [
        { item: '350L dual-compartment chest freezer', amount: 68000 },
        { item: 'Voltage surge guard & heavy cable', amount: 10000 },
        { item: 'Delivery & insulated crates', amount: 7000 }
      ]
    },
    {
      status: 'approved',
      category: 'Inventory & working capital',
      title: 'Wholesale foodstuff & palm oil buffer restock',
      purpose: 'Procure seasonal dry foodstuff and sealed 25L palm oil kegs ahead of festive market demand for distribution to 18 neighbourhood retailers.',
      impactSummary: 'Locks in 18% seasonal margin improvement and supports uninterrupted weekly supply.',
      timelineDays: 45,
      requestedAmount: 80000,
      approvedAmount: 80000,
      budgetItems: [
        { item: 'Sealed 25L palm oil kegs (12 units)', amount: 54000 },
        { item: 'Beans & garri bulk sacks', amount: 20000 },
        { item: 'Transport & depot handling', amount: 6000 }
      ]
    },
    {
      status: 'disbursed',
      category: 'Skills & certification',
      title: 'Patent medicine store shelving & cold-box setup',
      purpose: 'Install lockable glass dispensing cabinets and temperature-controlled cold-box storage at Nnebisi Road community chemist.',
      impactSummary: 'Meets regulatory storage standards for essential paediatric syrups and raises daily footfall.',
      timelineDays: 60,
      requestedAmount: 90000,
      approvedAmount: 90000,
      budgetItems: [
        { item: 'Aluminium-glass dispensing cabinets', amount: 58000 },
        { item: 'Insulated vaccine/syrup cold-box', amount: 22000 },
        { item: 'Digital thermo-hygrometer & fitting', amount: 10000 }
      ]
    },
    {
      status: 'declined',
      category: 'Equipment & machinery',
      title: 'Hair salon steamer & inverter backup upgrade',
      purpose: 'Upgrade drying hoods and install a 1.5kVA inverter backup system for uninterrupted evening styling appointments.',
      impactSummary: 'Extends productive salon operating hours into evening peak window.',
      timelineDays: 60,
      requestedAmount: 110000,
      approvedAmount: 0,
      budgetItems: [
        { item: '1.5kVA inverter & battery pack', amount: 78000 },
        { item: 'Standing hair steamers (2 units)', amount: 24000 },
        { item: 'Electrical change-over installation', amount: 8000 }
      ]
    }
  ];

  const grantApplications = grantBlueprints.map((bp, idx) => {
    const cus = customers[idx];
    const b = booklets[idx];
    const createdAt = today.subtract(12 - idx * 2, 'day').toISOString();
    const verifiedAt = today.subtract(9 - idx, 'day').toISOString();
    const decidedAt = today.subtract(5 - Math.min(4, idx), 'day').toISOString();
    const disbursedAt = bp.status === 'disbursed' ? today.subtract(2, 'day').toISOString() : null;
    const isVerified = ['committee_review', 'approved', 'disbursed'].includes(bp.status);
    const isDecided = ['approved', 'disbursed', 'declined'].includes(bp.status);

    const history = [
      {
        stage: 'pending',
        label: 'Application submitted',
        actor: cus.name,
        note: bp.title,
        at: createdAt
      }
    ];
    if (['screening', 'committee_review', 'approved', 'disbursed', 'declined'].includes(bp.status)) {
      history.push({
        stage: 'screening',
        label: 'Moved to verification',
        actor: 'Operations Lead',
        note: bp.status === 'screening' ? 'Queued for field premises & quote verification.' : 'Continuity ledger and active premises verified.',
        at: verifiedAt
      });
    }
    if (['committee_review', 'approved', 'disbursed', 'declined'].includes(bp.status)) {
      history.push({
        stage: 'committee_review',
        label: 'Forwarded to committee review',
        actor: 'Field Supervisor',
        note: 'All 4 verification checks passed; submitted for scorecard appraisal.',
        at: verifiedAt
      });
    }
    if (bp.status === 'approved' || bp.status === 'disbursed') {
      history.push({
        stage: 'approved',
        label: 'Award approved',
        actor: 'Founder',
        note: 'Strong savings continuity and itemised procurement plan approved.',
        at: decidedAt
      });
    } else if (bp.status === 'declined') {
      history.push({
        stage: 'declined',
        label: 'Application declined',
        actor: 'Founder',
        note: 'Requested equipment budget exceeds single-cycle cap; resubmit trimmed scope next cycle.',
        at: decidedAt
      });
    }
    if (bp.status === 'disbursed') {
      history.push({
        stage: 'disbursed',
        label: 'Grant disbursed',
        actor: 'Finance & Ops',
        note: 'GRN-TRF-2026-004 — Settled via Moniepoint MFB',
        at: disbursedAt
      });
    }

    return {
      id: `gap-${String(idx + 1).padStart(3, '0')}`,
      grantId: 'grn-2026-q4',
      customerId: cus.id,
      bookletId: b.id,
      continuousMonths: 7 + (idx % 2),
      title: bp.title,
      category: bp.category,
      requestedAmount: bp.requestedAmount,
      approvedAmount: bp.approvedAmount,
      purpose: bp.purpose,
      impactSummary: bp.impactSummary,
      timelineDays: bp.timelineDays,
      budgetItems: bp.budgetItems,
      payoutMethod: idx % 2 === 0 ? 'bank_transfer' : 'cash_pickup',
      payoutDetails: {
        bankName: 'Moniepoint MFB',
        accountNumber: `80341920${10 + idx}`,
        accountName: cus.name,
        branch: 'Asaba Main Office'
      },
      notes: 'Consistent daily savings verified across cycle.',
      status: bp.status,
      verification: {
        continuityVerified: isVerified || bp.status === 'declined',
        businessVerified: isVerified || bp.status === 'declined',
        identityVerified: isVerified || bp.status === 'declined',
        budgetVerified: isVerified,
        agentEndorsed: isVerified,
        notes: isVerified ? 'Physical shop location and vendor quote sighted by field agent.' : '',
        verifiedBy: isVerified ? 'Operations Lead' : '',
        verifiedAt: isVerified ? verifiedAt : null
      },
      scorecard: isDecided
        ? {
            consistency: bp.status === 'declined' ? 24 : 32,
            tenureVolume: bp.status === 'declined' ? 14 : 21,
            viabilityImpact: bp.status === 'declined' ? 10 : 22,
            endorsement: bp.status === 'declined' ? 8 : 13,
            total: bp.status === 'declined' ? 56 : 88,
            riskBand: bp.status === 'declined' ? 'Moderate' : 'Strong',
            recommendedAmount: bp.approvedAmount,
            notes: bp.status === 'declined' ? 'Cap exceeds current cycle tranche.' : 'High repayment/continuity discipline and clear ROI.',
            scoredBy: 'Grant Committee',
            scoredAt: decidedAt
          }
        : null,
      disbursement: bp.status === 'disbursed'
        ? {
            channel: 'bank_transfer',
            reference: 'GRN-TRF-2026-004',
            date: String(disbursedAt).slice(0, 10),
            trancheNote: 'Full single-tranche disbursement',
            recordedBy: 'Finance & Ops'
          }
        : null,
      disbursementReference: bp.status === 'disbursed' ? 'GRN-TRF-2026-004' : '',
      impactCheckIn: null,
      stageHistory: history,
      decisionNote: !isDecided
        ? ''
        : bp.status === 'declined'
          ? 'Requested equipment budget exceeds single-cycle cap; resubmit trimmed scope next cycle.'
          : 'Approved by Founder against 2026 Cycle 4 pool',
      decidedBy: isDecided ? 'usr-1' : null,
      decidedAt: isDecided ? decidedAt : null,
      createdAt,
      disbursedAt
    };
  });

  // Notifications & issues (in notifications collection with kind: 'notification' | 'issue')
  const notifications = [
    {
      id: 'ntf-001',
      kind: 'notification',
      category: 'shortfall',
      title: 'Deposit shortfall flagged',
      message: 'Agent Chinedu Eze recorded a ₦4,500 variance on Cable Point collections.',
      link: '/admin/reconciliation.html',
      targetRole: 'manager',
      read: false,
      createdAt: today.subtract(1, 'day').hour(17).toISOString()
    },
    {
      id: 'ntf-002',
      kind: 'notification',
      category: 'withdrawal',
      title: 'Pending early withdrawal review',
      message: 'Early withdrawal requests awaiting Manager approval.',
      link: '/admin/withdrawals.html',
      targetRole: 'manager',
      read: false,
      createdAt: today.subtract(1, 'day').hour(14).toISOString()
    },
    {
      id: 'ntf-003',
      kind: 'notification',
      category: 'grant',
      title: 'New Grant applications submitted',
      message: '2 grant applications from eligible 6+ month savers await Founder review.',
      link: '/admin/grants.html',
      targetRole: 'super_admin',
      read: false,
      createdAt: today.subtract(2, 'day').toISOString()
    },
    {
      id: 'ntf-004',
      kind: 'notification',
      category: 'adjustment',
      title: 'Adjustment request awaiting approval',
      message: 'Agent requested edit on collection entry due to extra cash handed post-visit.',
      link: '/admin/collections.html?tab=adjustments',
      targetRole: 'manager',
      read: false,
      createdAt: today.subtract(2, 'day').hour(11).toISOString()
    },
    {
      id: 'ntf-005',
      kind: 'notification',
      category: 'low_stock',
      title: 'Low unused booklet stock',
      message: 'Agent Chinedu Eze has fewer than 10 unused booklets remaining in assigned stock.',
      link: '/admin/booklets/batches.html',
      targetRole: 'manager',
      read: false,
      createdAt: today.subtract(3, 'day').toISOString()
    },
    {
      id: 'ntf-006',
      kind: 'notification',
      category: 'matured',
      title: 'Matured booklets ready for review',
      message: 'Completed booklets reached maturity date and are eligible for interest payout.',
      link: '/admin/booklets/index.html?status=matured',
      targetRole: 'manager',
      read: true,
      createdAt: today.subtract(4, 'day').toISOString()
    },
    {
      id: 'iss-001',
      kind: 'issue',
      type: 'shortfall',
      category: 'shortfall',
      title: 'Unresolved variance: Chinedu Eze (₦4,500)',
      message: 'Shortfall logged on deposit ZEN reference; awaiting agent receipt confirmation.',
      relatedCustomerId: null,
      relatedBookletId: null,
      relatedAgentId: 'agt-1',
      assigneeId: 'usr-2',
      assignedTo: 'usr-2',
      status: 'open',
      priority: 'high',
      read: false,
      notes: [
        {
          id: 'nte-001',
          actorId: 'usr-2',
          actorName: 'Chukwudi Okafor',
          text: 'Spoke with Chinedu Eze after closing; awaiting bank teller copy by tomorrow morning.',
          createdAt: today.subtract(5, 'day').toISOString()
        }
      ],
      createdAt: today.subtract(6, 'day').toISOString()
    },
    {
      id: 'iss-002',
      kind: 'issue',
      type: 'shortfall',
      category: 'shortfall',
      title: 'Delayed POS settlement: Ibrahim Musa (₦8,000)',
      message: 'Bank statement check scheduled for Summit Road deposit.',
      relatedCustomerId: null,
      relatedBookletId: null,
      relatedAgentId: 'agt-3',
      assigneeId: 'usr-2',
      assignedTo: 'usr-2',
      status: 'in_progress',
      priority: 'medium',
      read: false,
      notes: [
        {
          id: 'nte-002',
          actorId: 'usr-3',
          actorName: 'Tolu Adeleke',
          text: 'Requested Zenith Bank settlement batch trace for Summit Road terminal.',
          createdAt: today.subtract(10, 'day').toISOString()
        }
      ],
      createdAt: today.subtract(11, 'day').toISOString()
    },
    {
      id: 'iss-003',
      kind: 'issue',
      type: 'booklet',
      category: 'booklet',
      title: 'Damaged QR label reported on MW-2026-0042',
      message: 'Booklet cover torn; replacement printout requested.',
      relatedCustomerId: booklets[41]?.customerId || 'cus-001',
      relatedBookletId: 'MW-2026-0042',
      relatedAgentId: booklets[41]?.assignedAgentId || 'agt-1',
      assigneeId: 'usr-2',
      assignedTo: 'usr-2',
      status: 'resolved',
      priority: 'low',
      read: true,
      notes: [
        {
          id: 'nte-003',
          actorId: 'usr-2',
          actorName: 'Chukwudi Okafor',
          text: 'Printed fresh QR sticker from Print QR Sheet and handed to agent.',
          createdAt: today.subtract(14, 'day').toISOString()
        }
      ],
      createdAt: today.subtract(15, 'day').toISOString()
    },
    {
      id: 'iss-004',
      kind: 'issue',
      type: 'collection',
      category: 'collection',
      title: 'Customer queried Thursday collection entry',
      message: 'Ngozi Okafor asked to confirm double cash stamp on Thursday visit.',
      relatedCustomerId: 'cus-001',
      relatedBookletId: booklets[0]?.id || 'MW-2026-0001',
      relatedAgentId: 'agt-1',
      assigneeId: 'usr-1',
      assignedTo: 'usr-1',
      status: 'open',
      priority: 'medium',
      read: false,
      notes: [
        {
          id: 'nte-004',
          actorId: 'usr-2',
          actorName: 'Chukwudi Okafor',
          text: 'Escalated to verify physical booklet photo against ledger entry.',
          createdAt: today.subtract(1, 'day').toISOString()
        }
      ],
      createdAt: today.subtract(2, 'day').toISOString()
    }
  ];

  const auditLog = [
    {
      id: 'aud-001',
      actorId: 'usr-1',
      actorName: 'Adaora Nwosu',
      action: 'settings.update',
      entity: 'settings',
      entityId: 'grantPolicy',
      before: { profitSharePercent: 4, minContinuousMonths: 6 },
      after: { profitSharePercent: 5, minContinuousMonths: 6 },
      timestamp: today.subtract(30, 'day').toISOString()
    },
    {
      id: 'aud-002',
      actorId: 'usr-2',
      actorName: 'Chukwudi Okafor',
      action: 'booklets.assign_batch',
      entity: 'bookletBatches',
      entityId: 'bat-4',
      before: { assignedAgentId: null, count: 50 },
      after: { assignedAgentId: 'agt-4', count: 50 },
      timestamp: today.subtract(25, 'day').toISOString()
    },
    {
      id: 'aud-003',
      actorId: 'usr-1',
      actorName: 'Adaora Nwosu',
      action: 'settings.update',
      entity: 'settings',
      entityId: 'company',
      before: { supportPhone: '0803 555 0100', workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
      after: { supportPhone: '0803 555 0199', workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] },
      timestamp: today.subtract(12, 'day').toISOString()
    },
    {
      id: 'aud-004',
      actorId: 'usr-2',
      actorName: 'Chukwudi Okafor',
      action: 'collections.reverse_approve',
      entity: 'collectionAdjustments',
      entityId: 'adj-1',
      before: { status: 'pending', amount: 2000 },
      after: { status: 'approved', amount: 3000 },
      timestamp: today.subtract(5, 'day').toISOString()
    },
    {
      id: 'aud-005',
      actorId: 'usr-2',
      actorName: 'Chukwudi Okafor',
      action: 'withdrawals.approve',
      entity: 'withdrawals',
      entityId: 'wdr-003',
      before: { status: 'pending', decidedBy: null },
      after: { status: 'approved', decidedBy: 'usr-2' },
      timestamp: today.subtract(2, 'day').toISOString()
    }
  ];

  return {
    meta: {
      schemaVersion: SCHEMA_VERSION,
      seededAt: today.toISOString(),
      seedId: 20260401
    },
    settings,
    roles,
    permissions,
    users,
    agents,
    customers,
    accounts,
    bookletBatches,
    booklets,
    collections,
    collectionAdjustments,
    deposits,
    reconciliations,
    withdrawals,
    grants,
    grantApplications,
    notifications,
    auditLog,
    sessions: []
  };
}
