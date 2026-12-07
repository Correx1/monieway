import {
  createDataTable,
  renderBreadcrumb,
  renderButton,
  renderChart,
  renderCheckbox,
  renderDateInput,
  renderDropdownMenu,
  renderEmptyState,
  renderErrorState,
  renderFileInput,
  renderFormField,
  renderInput,
  renderKvList,
  renderMoneyInput,
  renderQrBlock,
  renderRadioGroup,
  renderSearchableSelect,
  renderSelect,
  renderSkeleton,
  renderStatCard,
  renderStepper,
  renderSwitch,
  renderTabs,
  renderTextarea
} from '../components/index.js';
import { formatBookletId, formatDate, formatMoney, formatPhone, formatRelativeTime } from '../core/format.js';
import { confirmDialog, openDrawer, openModal, toast } from '../core/ui.js';

const DEMO_CUSTOMERS = [
  { id: 'CUS-001', name: 'Ngozi Okafor', phone: '08034112201', packageName: 'Daily Basic', balance: 148000, status: 'Active', updatedAt: '2026-12-02' },
  { id: 'CUS-002', name: 'Chukwuma Nwosu', phone: '08065223314', packageName: 'Business Float', balance: 425000, status: 'Active', updatedAt: '2026-12-03' },
  { id: 'CUS-003', name: 'Amaka Eze', phone: '08027334455', packageName: 'Target Save', balance: 96000, status: 'Matured', updatedAt: '2026-11-29' },
  { id: 'CUS-004', name: 'Emeka Obi', phone: '08138445566', packageName: 'Family/Group Save', balance: 210000, status: 'Active', updatedAt: '2026-12-01' },
  { id: 'CUS-005', name: 'Ifeoma Udeh', phone: '07059556677', packageName: 'Daily Basic', balance: 64500, status: 'Pending Withdrawal', updatedAt: '2026-11-25' },
  { id: 'CUS-006', name: 'Obinna Okonkwo', phone: '08091667788', packageName: 'Business Float', balance: 312000, status: 'Active', updatedAt: '2026-12-03' },
  { id: 'CUS-007', name: 'Chidinma Nnadi', phone: '08032778899', packageName: 'Target Save', balance: 185000, status: 'Active', updatedAt: '2026-12-02' },
  { id: 'CUS-008', name: 'Tunde Adeyemi', phone: '08143889900', packageName: 'Daily Basic', balance: 42000, status: 'Inactive', updatedAt: '2026-10-18' }
];

function createSection(title, subtitle = '') {
  const section = document.createElement('section');
  section.className = 'card space-y-4';
  const header = document.createElement('div');
  header.className = 'space-y-0.5 pb-3 border-b border-border';
  const h2 = document.createElement('h2');
  h2.className = 'section-title';
  h2.textContent = title;
  header.appendChild(h2);
  if (subtitle) {
    const p = document.createElement('p');
    p.className = 'text-[13px] text-text-muted';
    p.textContent = subtitle;
    header.appendChild(p);
  }
  section.appendChild(header);
  return section;
}

function buildShowcase() {
  const app = document.getElementById('app');
  if (!app) return;

  const page = document.createElement('main');
  page.className = 'max-w-[1160px] mx-auto p-4 sm:p-6 space-y-6';

  // Header
  const header = document.createElement('header');
  header.className = 'space-y-2';
  header.appendChild(renderBreadcrumb({
    items: [
      { label: 'MonieWay', href: '/' },
      { label: 'Dev', href: '/dev/components.html' },
      { label: 'Component library' }
    ]
  }));
  const titleRow = document.createElement('div');
  titleRow.className = 'flex flex-wrap items-center justify-between gap-3';
  const h1 = document.createElement('h1');
  h1.className = 'page-title';
  h1.textContent = 'Shared UI component library';
  const note = document.createElement('span');
  note.className = 'text-[12px] text-text-muted';
  note.textContent = 'Tokens: neutral scale + single accent (#14532D) + danger (#B42318) + 4px radius';
  titleRow.appendChild(h1);
  titleRow.appendChild(note);
  header.appendChild(titleRow);
  page.appendChild(header);

  // 1. Buttons
  const btnSection = createSection('Buttons', 'Variants (primary, secondary, ghost, danger) across md, sm, disabled, and loading states.');
  const btnMdRow = document.createElement('div');
  btnMdRow.className = 'flex flex-wrap items-center gap-2';
  btnMdRow.appendChild(renderButton({ label: 'Primary action', variant: 'primary', icon: 'plus', onClick: () => toast('Primary button clicked') }));
  btnMdRow.appendChild(renderButton({ label: 'Secondary', variant: 'secondary', onClick: () => toast('Secondary button clicked') }));
  btnMdRow.appendChild(renderButton({ label: 'Ghost', variant: 'ghost', onClick: () => toast('Ghost button clicked') }));
  btnMdRow.appendChild(renderButton({ label: 'Destructive', variant: 'danger', icon: 'trash-2', onClick: () => toast.error('Destructive button triggered') }));
  btnMdRow.appendChild(renderButton({ label: 'Disabled', variant: 'primary', disabled: true }));
  btnMdRow.appendChild(renderButton({ label: 'Saving', variant: 'secondary', loading: true }));

  const btnSmRow = document.createElement('div');
  btnSmRow.className = 'flex flex-wrap items-center gap-2';
  btnSmRow.appendChild(renderButton({ label: 'Small primary', variant: 'primary', size: 'sm' }));
  btnSmRow.appendChild(renderButton({ label: 'Small secondary', variant: 'secondary', size: 'sm' }));
  btnSmRow.appendChild(renderButton({ label: 'Small ghost', variant: 'ghost', size: 'sm' }));
  btnSmRow.appendChild(renderButton({ label: 'Small danger', variant: 'danger', size: 'sm' }));
  btnSection.appendChild(btnMdRow);
  btnSection.appendChild(btnSmRow);
  page.appendChild(btnSection);

  // 2. Form fields
  const formSection = createSection('Form inputs and controls', 'Default, disabled, error, money formatting, searchable select, date, file preview, and toggles.');
  const formGrid = document.createElement('div');
  formGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';

  formGrid.appendChild(renderFormField({
    label: 'Customer full name',
    required: true,
    hint: 'Enter full legal name matching ID card.',
    control: renderInput({ placeholder: 'e.g. Ngozi Okafor', value: 'Ngozi Okafor' })
  }));

  formGrid.appendChild(renderFormField({
    label: 'Phone number (error state)',
    required: true,
    error: 'A customer with phone 0803 411 2201 already exists.',
    control: renderInput({ value: '08034112201', error: true })
  }));

  formGrid.appendChild(renderFormField({
    label: 'Disabled field',
    hint: 'Assigned sequentially from batch.',
    control: renderInput({ value: formatBookletId('mw-2026-0001'), disabled: true })
  }));

  const moneyReadout = document.createElement('span');
  moneyReadout.className = 'text-[12px] text-text-muted tabular-nums';
  moneyReadout.textContent = 'Stored number: 5000';
  const moneyCtrl = renderMoneyInput({
    value: 5000,
    onChange: (num) => {
      moneyReadout.textContent = `Stored number: ${num === null ? 'null' : num}`;
    }
  });
  const moneyField = renderFormField({
    label: 'Daily collection amount (Money input)',
    required: true,
    control: moneyCtrl.element
  });
  moneyField.appendChild(moneyReadout);
  formGrid.appendChild(moneyField);

  formGrid.appendChild(renderFormField({
    label: 'Savings package (Native select)',
    control: renderSelect({
      placeholder: 'Choose package',
      value: 'daily_basic',
      options: [
        { value: 'daily_basic', label: 'Daily Basic' },
        { value: 'target_save', label: 'Target Save' },
        { value: 'group_save', label: 'Family/Group Save' },
        { value: 'business_float', label: 'Business Float' }
      ]
    })
  }));

  const searchable = renderSearchableSelect({
    placeholder: 'Select field agent',
    value: 'agt-2',
    options: [
      { value: 'agt-1', label: 'Chinedu Eze — Cable Point' },
      { value: 'agt-2', label: 'Blessing Okoro — Okpanam Road' },
      { value: 'agt-3', label: 'Ibrahim Musa — Ogbeogonogo Market' },
      { value: 'agt-4', label: 'Grace Nwankwo — Summit Road' },
      { value: 'agt-5', label: 'kelechi Obi — DBS Junction' }
    ],
    onChange: (val) => toast(`Selected agent ID: ${val}`)
  });
  formGrid.appendChild(renderFormField({
    label: 'Assigned agent (Searchable select)',
    hint: 'Keyboard navigable with ArrowUp, ArrowDown, Enter, Escape.',
    control: searchable.element
  }));

  formGrid.appendChild(renderFormField({
    label: 'Start date',
    control: renderDateInput({ value: '2026-12-03' })
  }));

  formGrid.appendChild(renderFormField({
    label: 'Passport photo / Deposit slip (File input)',
    control: renderFileInput({ label: 'Upload image', helper: 'JPG or PNG, max 2MB' })
  }));

  const fullWidthArea = document.createElement('div');
  fullWidthArea.className = 'md:col-span-2';
  fullWidthArea.appendChild(renderFormField({
    label: 'Resolution notes (Textarea)',
    control: renderTextarea({ placeholder: 'Enter verification or variance note...' })
  }));
  formGrid.appendChild(fullWidthArea);

  const checksWrap = document.createElement('div');
  checksWrap.className = 'space-y-3';
  checksWrap.appendChild(renderCheckbox({
    label: 'Customer signed physical booklet',
    hint: 'Required for every cash visit.',
    checked: true
  }));
  checksWrap.appendChild(renderCheckbox({
    label: 'Disabled checkbox',
    disabled: true
  }));
  checksWrap.appendChild(renderSwitch({
    label: 'Require manager approval for reversals',
    hint: 'Original ledger entry stays visible.',
    checked: true,
    onChange: (val) => toast(`Switch set to ${val}`)
  }));
  formGrid.appendChild(checksWrap);

  formGrid.appendChild(renderRadioGroup({
    label: 'Payout channel',
    name: 'payout_channel',
    value: 'transfer',
    options: [
      { value: 'transfer', label: 'Bank transfer' },
      { value: 'cash', label: 'Cash at office' }
    ]
  }));

  formSection.appendChild(formGrid);
  page.appendChild(formSection);

  // 3. Navigation, Tabs, Stepper, Dropdown, Overlays
  const navSection = createSection('Navigation, tabs, stepper and overlays', 'Keyboard-operable tabs, stepper, dropdown menu, modals, drawers, confirm dialogs, and toasts.');

  let activeStep = 1;
  const stepperHost = document.createElement('div');
  const drawStepper = () => {
    stepperHost.replaceChildren(renderStepper({
      currentIndex: activeStep,
      steps: [
        { label: 'Customer details', description: 'Identity and KYC' },
        { label: 'Booklet & package', description: 'Term and rate' },
        { label: 'Confirm onboarding', description: 'Assign ID' }
      ],
      onStepClick: (idx) => {
        activeStep = idx;
        drawStepper();
      }
    }));
  };
  drawStepper();
  navSection.appendChild(stepperHost);

  const tabsNode = renderTabs({
    items: [
      {
        id: 'overview',
        label: 'Overview',
        content: () => renderKvList({
          items: [
            { label: 'Customer', value: 'Ngozi Okafor' },
            { label: 'Phone', value: formatPhone('08034112201') },
            { label: 'Booklet ID', value: formatBookletId('MW-2026-0001') },
            { label: 'Running balance', value: formatMoney(148000), numeric: true },
            { label: 'Last visit', value: `${formatDate('2026-12-02')} (${formatRelativeTime('2026-12-02')})` }
          ]
        })
      },
      {
        id: 'rules',
        label: 'Term rules',
        content: '<p class="text-[13px] text-text-muted">6-month Daily Basic tier earns 5% interest on final principal at maturity. Early withdrawal forfeits earned interest.</p>'
      },
      {
        id: 'hidden-perm',
        label: 'Restricted tab (hidden when denied)',
        permission: 'settings.rates.edit',
        content: '<p class="text-[13px] text-text">Visible only with settings.rates.edit permission.</p>'
      }
    ],
    can: (perm) => perm !== 'settings.rates.edit'
  });
  navSection.appendChild(tabsNode);

  const overlayActions = document.createElement('div');
  overlayActions.className = 'flex flex-wrap items-center gap-2 pt-2 border-t border-border';

  overlayActions.appendChild(renderButton({
    label: 'Open modal',
    variant: 'secondary',
    size: 'sm',
    onClick: () => {
      const m = openModal({
        title: 'Assign booklet batch',
        content: '<p class="text-[14px] text-text-muted">Assigning batch MW-2026-B04 (50 booklets) to Blessing Okoro.</p>',
        footer: [
          renderButton({ label: 'Cancel', variant: 'secondary', size: 'sm', onClick: () => m.close() }),
          renderButton({
            label: 'Assign batch',
            variant: 'primary',
            size: 'sm',
            onClick: () => {
              m.close();
              toast('Batch assigned');
            }
          })
        ]
      });
    }
  }));

  overlayActions.appendChild(renderButton({
    label: 'Open drawer',
    variant: 'secondary',
    size: 'sm',
    onClick: () => {
      const d = openDrawer({
        title: 'Collection entry #COL-4102',
        subtitle: 'Posted by Chinedu Eze',
        content: renderKvList({
          items: [
            { label: 'Booklet', value: 'MW-2026-0001' },
            { label: 'Amount', value: formatMoney(5000), numeric: true },
            { label: 'Status', value: 'Posted' },
            { label: 'Sync state', value: 'Synced' }
          ]
        }),
        footer: renderButton({ label: 'Close', variant: 'secondary', size: 'sm', onClick: () => d.close() })
      });
    }
  }));

  overlayActions.appendChild(renderButton({
    label: 'Confirm dialog',
    variant: 'secondary',
    size: 'sm',
    onClick: async () => {
      const ok = await confirmDialog({
        title: 'Approve deposit match',
        message: 'Confirm that bank deposit reference DEP-8831 matches today’s scanned collections.',
        confirmLabel: 'Approve match'
      });
      toast(ok ? 'Deposit confirmed' : 'Action cancelled');
    }
  }));

  overlayActions.appendChild(renderButton({
    label: 'Danger confirm',
    variant: 'danger',
    size: 'sm',
    onClick: async () => {
      const ok = await confirmDialog({
        title: 'Reset demo data',
        message: 'This restores the mock database to its initial seed state and clears local edits.',
        confirmLabel: 'Reset data',
        danger: true
      });
      if (ok) toast.error('Demo reset confirmed (preview only)');
    }
  }));

  overlayActions.appendChild(renderButton({
    label: 'Show toast',
    variant: 'ghost',
    size: 'sm',
    onClick: () => toast('Collection saved to ledger', { actionLabel: 'Undo', onAction: () => toast('Undo clicked') })
  }));

  overlayActions.appendChild(renderButton({
    label: 'Show error toast',
    variant: 'ghost',
    size: 'sm',
    onClick: () => toast.error('Daily reconciliation has an unresolved shortfall of ₦4,500')
  }));

  overlayActions.appendChild(renderDropdownMenu({
    triggerLabel: 'Actions menu',
    triggerIcon: 'chevron-down',
    triggerVariant: 'secondary',
    items: [
      { label: 'View customer', onClick: () => toast('View customer') },
      { label: 'Reassign agent', onClick: () => toast('Reassign agent') },
      { divider: true },
      { label: 'Deactivate account', danger: true, onClick: () => toast.error('Deactivate clicked') }
    ]
  }));

  navSection.appendChild(overlayActions);
  page.appendChild(navSection);

  // 4. Data visualisation, Stat cards, QR
  const dataVizSection = createSection('Stats, charts and QR block', 'Charts strictly use --accent and neutral grays. QR block renders via qrcode.');
  const statsGrid = document.createElement('div');
  statsGrid.className = 'grid grid-cols-1 sm:grid-cols-3 gap-4';
  statsGrid.appendChild(renderStatCard({
    label: 'Collections today',
    value: formatMoney(842500),
    subtext: 'Target: ₦875,000 across 5 agents',
    progress: 96
  }));
  statsGrid.appendChild(renderStatCard({
    label: 'Active booklets',
    value: '172',
    subtext: '28 unused in agent stock'
  }));
  statsGrid.appendChild(renderStatCard({
    label: 'Pending withdrawals',
    value: '4',
    subtext: 'Total payable: ₦318,000'
  }));
  dataVizSection.appendChild(statsGrid);

  const vizGrid = document.createElement('div');
  vizGrid.className = 'grid grid-cols-1 lg:grid-cols-3 gap-4 items-start';

  const chartCard = document.createElement('div');
  chartCard.className = 'lg:col-span-2 border border-border rounded-[var(--radius)] p-4 bg-surface space-y-2';
  const chartTitle = document.createElement('div');
  chartTitle.className = 'text-[13px] font-medium text-text';
  chartTitle.textContent = 'Daily collections vs target (7-day sample)';
  chartCard.appendChild(chartTitle);
  const chartWrap = renderChart({
    type: 'line',
    height: 210,
    data: {
      labels: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
      datasets: [
        { label: 'Collections (NGN)', data: [810000, 865000, 795000, 902000, 880000, 842500] },
        { label: 'Target (NGN)', data: [850000, 850000, 850000, 850000, 850000, 850000] }
      ]
    }
  });
  chartCard.appendChild(chartWrap.element);

  const qrHost = document.createElement('div');
  qrHost.className = 'flex justify-center lg:justify-end';
  qrHost.appendChild(renderQrBlock({
    value: 'https://monieway.app/q/MW-2026-0001',
    label: 'MW-2026-0001',
    sublabel: 'Ngozi Okafor · Daily Basic (6m)',
    showDownload: true
  }));

  vizGrid.appendChild(chartCard);
  vizGrid.appendChild(qrHost);
  dataVizSection.appendChild(vizGrid);
  page.appendChild(dataVizSection);

  // 5. Empty, loading, and error states
  const statesSection = createSection('Empty, loading and error states', 'Uniform states shared across all lists and views.');
  const statesGrid = document.createElement('div');
  statesGrid.className = 'grid grid-cols-1 md:grid-cols-2 gap-4';
  statesGrid.appendChild(renderEmptyState({
    title: 'No pending grant applications',
    message: 'Eligible customers who have saved continuously for 6 months can submit an application.',
    actionLabel: 'View policy',
    onAction: () => toast('Opened policy')
  }));
  statesGrid.appendChild(renderErrorState({
    title: 'Failed to load reconciliation',
    message: 'Unable to fetch daily deposit totals from the mock service.',
    onRetry: () => toast('Retrying request')
  }));
  statesSection.appendChild(statesGrid);
  statesSection.appendChild(renderSkeleton({ variant: 'card' }));
  page.appendChild(statesSection);

  // 6. DataTable
  const tableSection = createSection('DataTable', 'Server-style search, filters, sorting, pagination, sticky header, right-aligned tabular money, permission-aware actions, and CSV export.');
  let simulatedMode = 'normal';
  let allowDeactivate = true;

  const controlsBar = document.createElement('div');
  controlsBar.className = 'flex flex-wrap items-center gap-2';

  let tableApi = null;
  const setMode = (mode) => {
    simulatedMode = mode;
    tableApi?.reload();
  };

  controlsBar.appendChild(renderButton({ label: 'Normal data', variant: 'secondary', size: 'sm', onClick: () => setMode('normal') }));
  controlsBar.appendChild(renderButton({ label: 'Force empty', variant: 'secondary', size: 'sm', onClick: () => setMode('empty') }));
  controlsBar.appendChild(renderButton({ label: 'Force error', variant: 'secondary', size: 'sm', onClick: () => setMode('error') }));
  controlsBar.appendChild(renderSwitch({
    label: 'Allow deactivate permission',
    checked: true,
    onChange: (val) => {
      allowDeactivate = val;
      tableApi?.reload();
    }
  }));
  tableSection.appendChild(controlsBar);

  tableApi = createDataTable({
    pageSize: 5,
    searchPlaceholder: 'Search customer or phone...',
    filters: [
      {
        key: 'packageName',
        label: 'Package',
        options: [
          { value: 'Daily Basic', label: 'Daily Basic' },
          { value: 'Target Save', label: 'Target Save' },
          { value: 'Family/Group Save', label: 'Family/Group Save' },
          { value: 'Business Float', label: 'Business Float' }
        ]
      },
      {
        key: 'status',
        label: 'Status',
        options: [
          { value: 'Active', label: 'Active' },
          { value: 'Matured', label: 'Matured' },
          { value: 'Pending Withdrawal', label: 'Pending Withdrawal' },
          { value: 'Inactive', label: 'Inactive' }
        ]
      }
    ],
    columns: [
      { key: 'id', label: 'ID', sortable: true },
      { key: 'name', label: 'Customer', sortable: true },
      { key: 'phone', label: 'Phone', render: (v) => formatPhone(v) },
      { key: 'packageName', label: 'Package', sortable: true },
      { key: 'balance', label: 'Balance', type: 'money', sortable: true },
      { key: 'status', label: 'Status', sortable: true },
      { key: 'updatedAt', label: 'Last activity', type: 'date', sortable: true }
    ],
    selectable: true,
    can: (perm) => (perm === 'customers.deactivate' ? allowDeactivate : true),
    bulkActions: [
      { label: 'Reassign agent', permission: 'customers.edit', onClick: (ids) => toast(`Reassign ${ids.length} customers`) },
      { label: 'Deactivate', danger: true, permission: 'customers.deactivate', onClick: (ids) => toast.error(`Deactivate ${ids.length} customers`) }
    ],
    rowActions: [
      { label: 'View details', permission: 'customers.view', onClick: (row) => toast(`Viewing ${row.name}`) },
      { label: 'Record collection', permission: 'collections.create', onClick: (row) => toast(`Collection for ${row.name}`) },
      { label: 'Deactivate', danger: true, permission: 'customers.deactivate', onClick: (row) => toast.error(`Deactivate ${row.name}`) }
    ],
    onRowClick: (row) => toast(`Row clicked: ${row.name}`),
    exportFilename: 'monieway-components-demo.csv',
    fetchData: async ({ page, pageSize, search, sortBy, sortDir, filters }) => {
      await new Promise((r) => setTimeout(r, 120));
      if (simulatedMode === 'error') {
        throw new Error('Simulated table load failure.');
      }
      if (simulatedMode === 'empty') {
        return { items: [], total: 0, page: 1, pageSize };
      }

      let rows = [...DEMO_CUSTOMERS];
      if (search) {
        const q = search.toLowerCase();
        rows = rows.filter((r) =>
          r.name.toLowerCase().includes(q) ||
          r.phone.toLowerCase().includes(q) ||
          r.id.toLowerCase().includes(q)
        );
      }
      for (const [k, v] of Object.entries(filters || {})) {
        if (v) rows = rows.filter((r) => String(r[k]) === String(v));
      }
      if (sortBy) {
        rows.sort((a, b) => {
          const av = a[sortBy];
          const bv = b[sortBy];
          const cmp = typeof av === 'number' && typeof bv === 'number'
            ? av - bv
            : String(av ?? '').localeCompare(String(bv ?? ''));
          return sortDir === 'desc' ? -cmp : cmp;
        });
      }
      const total = rows.length;
      const offset = (page - 1) * pageSize;
      return {
        items: rows.slice(offset, offset + pageSize),
        total,
        page,
        pageSize
      };
    }
  });

  tableSection.appendChild(tableApi.element);
  page.appendChild(tableSection);

  app.replaceChildren(page);
}

buildShowcase();
