(() => {
  'use strict';

  const STORAGE_KEY = 'biz_ledger_data_v1';

  const DEFAULT_CATEGORIES = {
    income: ['粽子零售', '团购礼盒', '主营业务收入', '货款回笼', '其他收入'],
    expense: ['糯米/原料采购', '粽叶/包装采购', '员工工资', '房租物业', '水电燃气', '物流快递', '推广营销', '税费社保', '其他支出']
  };

  const DEFAULT_FLAVORS = [
    '鲜肉粽', '蛋黄鲜肉粽', '蜜枣粽', '红豆沙粽', '板栗鲜肉粽', '碱水粽', '八宝粽', '梅干菜肉粽'
  ];

  const DEFAULT_WORKERS = ['张阿姨', '李阿姨', '王师傅'];

  const DEFAULT_ACCOUNTS = [
    { id: 'acc_bank', name: '对公基本户', type: 'bank', initialBalance: 0 },
    { id: 'acc_wechat', name: '微信收款', type: 'wechat', initialBalance: 0 },
    { id: 'acc_alipay', name: '支付宝', type: 'alipay', initialBalance: 0 },
    { id: 'acc_cash', name: '现金备用金', type: 'cash', initialBalance: 0 }
  ];

  const ACCOUNT_TYPE_LABELS = {
    bank: '对公银行',
    wechat: '微信',
    alipay: '支付宝',
    cash: '现金',
    other: '其他'
  };

  const INVOICE_LABELS = {
    none: '无票',
    normal: '普票',
    special: '专票'
  };

  const CONTACT_ROLE_LABELS = {
    customer: '客户',
    supplier: '供应商',
    both: '客户/供应商'
  };

  function todayStr() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }

  function currentMonthStr() {
    return todayStr().slice(0, 7);
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function defaultState() {
    return {
      companyName: '锦糯香',
      accounts: JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS)),
      categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
      flavors: [...DEFAULT_FLAVORS],
      workers: [...DEFAULT_WORKERS],
      contacts: [],
      transactions: [],
      arApItems: [],
      productionLogs: []
    };
  }

  function loadData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultState();
      const p = JSON.parse(raw);
      const logs = Array.isArray(p.productionLogs) ? p.productionLogs : [];
      const savedWorkers = Array.isArray(p.workers) && p.workers.length ? p.workers : [...DEFAULT_WORKERS];
      logs.forEach((item) => {
        if (item.worker && !savedWorkers.includes(item.worker)) savedWorkers.push(item.worker);
      });
      return {
        companyName: p.companyName && p.companyName !== '我的企业账本' ? p.companyName : '锦糯香',
        accounts: Array.isArray(p.accounts) && p.accounts.length ? p.accounts : JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS)),
        categories: p.categories && p.categories.income && p.categories.expense ? p.categories : JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
        flavors: Array.isArray(p.flavors) && p.flavors.length ? p.flavors : [...DEFAULT_FLAVORS],
        workers: savedWorkers,
        contacts: Array.isArray(p.contacts) ? p.contacts : [],
        transactions: Array.isArray(p.transactions) ? p.transactions : [],
        arApItems: Array.isArray(p.arApItems) ? p.arApItems : [],
        productionLogs: logs
      };
    } catch (_) {
      return defaultState();
    }
  }

  let data = loadData();
  const ui = {
    activeTab: 'dashboard',
    selectedMonth: currentMonthStr(),
    hideAmounts: false,
    ledgerSub: 'flow',      // 'flow' | 'arap' | 'contacts'
    txFilter: 'all',        // 'all' | 'income' | 'expense' | 'transfer'
    arapFilter: 'ar',       // 'ar' | 'ap' | 'settled'
    prodTab: 'daily',       // 'daily' | 'byWorker' | 'byFlavor'
    reportMode: 'month',    // 'month' | 'year'
    sheetMode: 'money',     // 'money' | 'zongzi'
    entryType: 'expense',   // 'expense' | 'income' | 'ar' | 'ap' | 'transfer'
    editingSource: null     // null | 'tx' | 'arap'
  };

  function saveData() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function fmtMoney(num, withSign = false) {
    if (ui.hideAmounts) return '****';
    const n = Number(num) || 0;
    const abs = Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (withSign) {
      if (n > 0) return `+¥${abs}`;
      if (n < 0) return `-¥${abs}`;
      return '¥0.00';
    }
    return n < 0 ? `-¥${abs}` : `¥${abs}`;
  }

  function fmtNum(num) {
    return (Number(num) || 0).toLocaleString('zh-CN');
  }

  function fmtMonthCN(ym) {
    const [y, m] = ym.split('-');
    return `${y}年${Number(m)}月`;
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function getAccountName(id) {
    const acc = data.accounts.find((a) => a.id === id);
    return acc ? acc.name : '未关联账户';
  }

  function computeAccountBalances() {
    const map = {};
    data.accounts.forEach((a) => { map[a.id] = Number(a.initialBalance) || 0; });
    data.transactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income' && map[tx.accountId] !== undefined) map[tx.accountId] += amt;
      else if (tx.type === 'expense' && map[tx.accountId] !== undefined) map[tx.accountId] -= amt;
      else if (tx.type === 'transfer') {
        if (map[tx.accountId] !== undefined) map[tx.accountId] -= amt;
        if (map[tx.toAccountId] !== undefined) map[tx.toAccountId] += amt;
      }
    });
    return map;
  }

  function ensureContactExists(name, roleHint) {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    if (!data.contacts.some((c) => c.name === trimmed)) {
      data.contacts.push({ id: uid('ct'), name: trimmed, role: roleHint || 'customer', phone: '', note: '' });
    }
  }

  function ensureWorkerExists(name) {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    if (!data.workers.includes(trimmed)) {
      data.workers.push(trimmed);
    }
  }

  // ==================== 视图渲染 ====================

  function renderAll() {
    document.getElementById('companyNameTitle').textContent = data.companyName;
    document.getElementById('companyNameInput').value = data.companyName;
    document.getElementById('currentMonthBtn').textContent = fmtMonthCN(ui.selectedMonth);
    syncFilterDropdowns();
    renderDashboard();
    renderLedgerView();
    renderProductionView();
    renderReportsView();
    renderSettingsView();
  }

  function syncFilterDropdowns() {
    // 客户/供应商 datalist
    const contactNames = new Set(data.contacts.map((c) => c.name));
    data.transactions.forEach((t) => { if (t.contact) contactNames.add(t.contact); });
    data.arApItems.forEach((i) => { if (i.contact) contactNames.add(i.contact); });
    document.getElementById('contactsDatalist').innerHTML =
      [...contactNames].map((n) => `<option value="${escapeHtml(n)}"></option>`).join('');

    // 包粽子筛选下拉
    const workerSet = new Set(data.workers);
    data.productionLogs.forEach((p) => { if (p.worker) workerSet.add(p.worker); });
    const wSel = document.getElementById('prodWorkerFilter');
    const prevW = wSel.value || 'all';
    wSel.innerHTML = '<option value="all">全部包粽人</option>' +
      [...workerSet].map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
    if ([...wSel.options].some((o) => o.value === prevW)) wSel.value = prevW;

    const flavorSet = new Set(data.flavors);
    data.productionLogs.forEach((p) => { if (p.flavor) flavorSet.add(p.flavor); });
    const fSel = document.getElementById('prodFlavorFilter');
    const prevF = fSel.value || 'all';
    fSel.innerHTML = '<option value="all">全部口味</option>' +
      [...flavorSet].map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
    if ([...fSel.options].some((o) => o.value === prevF)) fSel.value = prevF;
  }

  function renderDashboard() {
    const balances = computeAccountBalances();
    const totalBal = Object.values(balances).reduce((s, v) => s + v, 0);

    const monthTxs = data.transactions.filter((t) => (t.date || '').startsWith(ui.selectedMonth));
    const mInc = monthTxs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const mExp = monthTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    document.getElementById('dashMonthTag').textContent = fmtMonthCN(ui.selectedMonth);
    document.getElementById('totalBalanceVal').textContent = fmtMoney(totalBal);
    document.getElementById('monthIncomeVal').textContent = fmtMoney(mInc);
    document.getElementById('monthExpenseVal').textContent = fmtMoney(mExp);
    document.getElementById('monthNetVal').textContent = fmtMoney(mInc - mExp, true);

    // 今日与本月包粽子
    const today = todayStr();
    const todayQty = data.productionLogs.filter((p) => p.date === today).reduce((s, p) => s + Number(p.quantity), 0);
    const monthQty = data.productionLogs.filter((p) => (p.date || '').startsWith(ui.selectedMonth)).reduce((s, p) => s + Number(p.quantity), 0);
    document.getElementById('dashTodayZongzi').innerHTML = `${fmtNum(todayQty)} <small>个</small>`;
    document.getElementById('dashMonthZongzi').textContent = `${Number(ui.selectedMonth.slice(5))}月累计 ${fmtNum(monthQty)} 个`;

    // 未结往来
    const arSum = data.arApItems
      .filter((i) => i.type === 'ar' && i.status !== 'settled')
      .reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
    const apSum = data.arApItems
      .filter((i) => i.type === 'ap' && i.status !== 'settled')
      .reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
    document.getElementById('dashPendingAr').textContent = fmtMoney(arSum);
    document.getElementById('dashPendingAp').textContent = fmtMoney(apSum);

    // 2x2 账户网格
    document.getElementById('dashboardAccountsGrid').innerHTML = data.accounts.map((a) => `
      <div class="account-tile" data-edit-account="${a.id}">
        <div class="account-tile-meta">${ACCOUNT_TYPE_LABELS[a.type] || '账户'}</div>
        <div class="account-tile-name">${escapeHtml(a.name)}</div>
        <div class="account-tile-bal">${fmtMoney(balances[a.id] || 0)}</div>
      </div>
    `).join('');

    // 最近账目
    const recent = [...data.transactions]
      .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))
      .slice(0, 5);

    const recentBox = document.getElementById('dashboardRecentList');
    if (!recent.length) {
      recentBox.innerHTML = `
        <div class="empty-box">
          <strong>还没有账目记录</strong>
          点底部正中间的「+」即可记第一笔账或包粽子产量
        </div>`;
    } else {
      recentBox.innerHTML = recent.map(renderTxItemHtml).join('');
    }
  }

  function renderTxItemHtml(tx) {
    const isInc = tx.type === 'income';
    const isExp = tx.type === 'expense';
    const isTr = tx.type === 'transfer';
    const iconCls = isInc ? 'icon-income' : isExp ? 'icon-expense' : 'icon-transfer';
    const iconTxt = isInc ? '收' : isExp ? '支' : '转';
    const amtCls = isInc ? 'text-green' : isExp ? 'text-red' : 'text-blue';
    const amtTxt = isInc ? `+${fmtMoney(tx.amount)}` : isExp ? `-${fmtMoney(tx.amount)}` : fmtMoney(tx.amount);
    const title = isTr
      ? `${getAccountName(tx.accountId)} → ${getAccountName(tx.toAccountId)}`
      : (tx.category || (isInc ? '其他收入' : '其他支出'));

    const details = [];
    if (!isTr) details.push(getAccountName(tx.accountId));
    if (tx.contact) details.push(tx.contact);
    if (tx.note) details.push(tx.note);

    let invBadge = '';
    if (!isTr && tx.invoiceType && tx.invoiceType !== 'none') {
      const cls = tx.invoiceType === 'special' ? 'blue' : 'orange';
      invBadge = `<span class="tag-badge ${cls}">${INVOICE_LABELS[tx.invoiceType]}</span>`;
    }

    return `
      <div class="row-item" data-edit-tx="${tx.id}">
        <div class="row-left">
          <div class="row-icon ${iconCls}">${iconTxt}</div>
          <div class="row-main">
            <div class="row-title-line">
              <span class="row-title">${escapeHtml(title)}</span>
              ${invBadge}
            </div>
            <div class="row-sub">${escapeHtml(details.join(' · ') || '点击可编辑')}</div>
          </div>
        </div>
        <div class="row-right">
          <div class="row-amount ${amtCls}">${amtTxt}</div>
          <div class="row-date">${(tx.date || '').slice(5)}</div>
        </div>
      </div>
    `;
  }

  // ==================== 账本页 (流水 + 应收应付 + 客户) ====================

  function renderLedgerView() {
    document.querySelectorAll('#ledgerSubTabs .seg-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.ledgerSub === ui.ledgerSub);
    });

    document.getElementById('ledgerPaneFlow').classList.toggle('hidden', ui.ledgerSub !== 'flow');
    document.getElementById('ledgerPaneArAp').classList.toggle('hidden', ui.ledgerSub !== 'arap');
    document.getElementById('ledgerPaneContacts').classList.toggle('hidden', ui.ledgerSub !== 'contacts');

    if (ui.ledgerSub === 'flow') renderLedgerFlow();
    else if (ui.ledgerSub === 'arap') renderLedgerArAp();
    else renderLedgerContacts();
  }

  function renderLedgerFlow() {
    document.querySelectorAll('#ledgerTypePills .filter-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.txFilter === ui.txFilter);
    });

    const kw = (document.getElementById('ledgerSearch').value || '').trim().toLowerCase();
    const list = data.transactions.filter((t) => {
      if (!(t.date || '').startsWith(ui.selectedMonth)) return false;
      if (ui.txFilter !== 'all' && t.type !== ui.txFilter) return false;
      if (kw) {
        const hay = `${t.category || ''} ${t.contact || ''} ${t.note || ''} ${t.invoiceNo || ''} ${getAccountName(t.accountId)}`.toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    }).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));

    const inc = list.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const exp = list.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    document.getElementById('ledgerSummaryStrip').innerHTML = `
      <span>${fmtMonthCN(ui.selectedMonth)} · ${list.length} 笔</span>
      <span>收 ${fmtMoney(inc)} / 支 ${fmtMoney(exp)}</span>
    `;

    const box = document.getElementById('ledgerGroupsContainer');
    if (!list.length) {
      box.innerHTML = `
        <div class="apple-card empty-box">
          <strong>本月暂无流水记录</strong>
          可切换上方月份，或点击底部正中「+」记一笔账
        </div>`;
      return;
    }

    const groups = {};
    list.forEach((t) => {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });

    box.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((date) => {
      const items = groups[date];
      const dInc = items.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const dExp = items.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      return `
        <div class="day-group">
          <div class="day-header">
            <span>${date}</span>
            <span>收 ${fmtMoney(dInc)} · 支 ${fmtMoney(dExp)}</span>
          </div>
          <div class="apple-card list-card">
            ${items.map(renderTxItemHtml).join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  function renderLedgerArAp() {
    document.querySelectorAll('#arapFilterPills .filter-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.arapFilter === ui.arapFilter);
    });

    const items = data.arApItems.filter((i) => {
      if (ui.arapFilter === 'settled') return i.status === 'settled';
      return i.type === ui.arapFilter && i.status !== 'settled';
    }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

    const remainSum = items.reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
    const totalSum = items.reduce((s, i) => s + Number(i.amount), 0);
    const strip = document.getElementById('arapSummaryStrip');
    if (ui.arapFilter === 'ar') strip.innerHTML = `<span>待收款 ${items.length} 笔</span><span>待收合计 ${fmtMoney(remainSum)}</span>`;
    else if (ui.arapFilter === 'ap') strip.innerHTML = `<span>待付款 ${items.length} 笔</span><span>待付合计 ${fmtMoney(remainSum)}</span>`;
    else strip.innerHTML = `<span>已结清 ${items.length} 笔</span><span>累计核销 ${fmtMoney(totalSum)}</span>`;

    const box = document.getElementById('arapListContainer');
    if (!items.length) {
      box.innerHTML = `
        <div class="apple-card empty-box">
          <strong>暂无相关赊账记录</strong>
          点击右上角「+ 记赊账」可登记客户欠款或供应商货款
        </div>`;
      return;
    }

    box.innerHTML = items.map((item) => {
      const amt = Number(item.amount) || 0;
      const settled = Number(item.settledAmount) || 0;
      const remain = Math.max(0, amt - settled);
      const pct = amt > 0 ? Math.min(100, Math.round((settled / amt) * 100)) : 100;
      const isAr = item.type === 'ar';
      const overdue = item.status !== 'settled' && item.dueDate && item.dueDate < todayStr();

      return `
        <div class="item-card">
          <div class="item-card-top">
            <div>
              <div class="item-card-title">
                <span class="tag-badge ${isAr ? 'orange' : 'blue'}" style="margin-right:5px;">${isAr ? '应收' : '应付'}</span>
                ${escapeHtml(item.contact || '未填单位')}
              </div>
              <div class="item-card-sub">
                ${escapeHtml(item.category || '')} · 登记 ${item.date}
                ${item.dueDate ? ` · 约定 ${item.dueDate}` : ''}
                ${overdue ? ' <strong class="text-red">(逾期)</strong>' : ''}
              </div>
              ${item.note ? `<div class="item-card-sub">${escapeHtml(item.note)}</div>` : ''}
            </div>
            <div style="text-align:right;">
              <div class="row-amount ${isAr ? 'text-orange' : 'text-purple'}">${fmtMoney(item.status === 'settled' ? amt : remain)}</div>
              <div class="row-date">总额 ${fmtMoney(amt)}</div>
            </div>
          </div>
          <div class="progress-track"><div class="progress-bar" style="width:${pct}%"></div></div>
          <div class="item-card-foot">
            <span class="row-date">已核销 ${fmtMoney(settled)} (${pct}%)</span>
            <div style="display:flex;gap:8px;">
              <button type="button" class="apple-btn apple-btn-gray apple-btn-sm" data-edit-arap="${item.id}">编辑</button>
              ${item.status !== 'settled' ? `<button type="button" class="apple-btn apple-btn-blue apple-btn-sm" data-settle-arap="${item.id}">${isAr ? '核销收款' : '核销付款'}</button>` : ''}
            </div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderLedgerContacts() {
    document.getElementById('contactsCountText').textContent = `共 ${data.contacts.length} 家客户 / 供应商`;
    const box = document.getElementById('contactsListContainer');
    if (!data.contacts.length) {
      box.innerHTML = `
        <div class="apple-card empty-box">
          <strong>暂无往来单位</strong>
          点击「+ 新增单位」建档，或在记账时输入客户名自动保存
        </div>`;
      return;
    }

    box.innerHTML = data.contacts.map((c) => {
      const inc = data.transactions.filter((t) => t.type === 'income' && t.contact === c.name).reduce((s, t) => s + Number(t.amount), 0);
      const exp = data.transactions.filter((t) => t.type === 'expense' && t.contact === c.name).reduce((s, t) => s + Number(t.amount), 0);
      const ar = data.arApItems.filter((i) => i.type === 'ar' && i.status !== 'settled' && i.contact === c.name).reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
      const ap = data.arApItems.filter((i) => i.type === 'ap' && i.status !== 'settled' && i.contact === c.name).reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
      return `
        <div class="item-card">
          <div class="item-card-top">
            <div>
              <div class="item-card-title">${escapeHtml(c.name)} <span class="tag-badge">${CONTACT_ROLE_LABELS[c.role] || '往来'}</span></div>
              <div class="item-card-sub">${escapeHtml([c.phone, c.note].filter(Boolean).join(' · ') || '无备注信息')}</div>
            </div>
            <button type="button" class="apple-btn apple-btn-gray apple-btn-sm" data-edit-contact="${c.id}">编辑</button>
          </div>
          <div class="item-card-sub" style="display:flex;flex-wrap:wrap;gap:12px;margin-top:8px;">
            <span>累计收: <strong class="text-green">${fmtMoney(inc)}</strong></span>
            <span>累计付: <strong class="text-red">${fmtMoney(exp)}</strong></span>
            ${ar > 0 ? `<span>待收: <strong class="text-orange">${fmtMoney(ar)}</strong></span>` : ''}
            ${ap > 0 ? `<span>待付: <strong class="text-purple">${fmtMoney(ap)}</strong></span>` : ''}
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== 包粽子页 ====================

  function renderProductionView() {
    document.querySelectorAll('#prodSubTabs .seg-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.prodTab === ui.prodTab);
    });

    const today = todayStr();
    const todayQty = data.productionLogs.filter((p) => p.date === today).reduce((s, p) => s + Number(p.quantity), 0);
    const monthLogs = data.productionLogs.filter((p) => (p.date || '').startsWith(ui.selectedMonth));
    const monthQty = monthLogs.reduce((s, p) => s + Number(p.quantity), 0);
    const workerCount = new Set(monthLogs.map((p) => p.worker).filter(Boolean)).size;
    const flavorCount = new Set(monthLogs.map((p) => p.flavor).filter(Boolean)).size;

    document.getElementById('prodMonthBadge').textContent = fmtMonthCN(ui.selectedMonth);
    document.getElementById('prodTodayHero').innerHTML = `${fmtNum(todayQty)} <small style="font-size:16px;font-weight:600;color:var(--text-secondary);">个</small>`;
    document.getElementById('prodMonthTotal').textContent = `${fmtNum(monthQty)} 个`;
    document.getElementById('prodWorkerCount').textContent = `${workerCount} 人`;
    document.getElementById('prodFlavorCount').textContent = `${flavorCount} 种`;

    document.getElementById('prodFilterCard').classList.toggle('hidden', ui.prodTab !== 'daily');
    const box = document.getElementById('productionListContainer');

    if (ui.prodTab === 'daily') {
      const wF = document.getElementById('prodWorkerFilter').value;
      const fF = document.getElementById('prodFlavorFilter').value;
      const filtered = monthLogs.filter((p) => {
        if (wF !== 'all' && p.worker !== wF) return false;
        if (fF !== 'all' && p.flavor !== fF) return false;
        return true;
      }).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));

      if (!filtered.length) {
        box.innerHTML = `
          <div class="apple-card empty-box">
            <strong>本月还没有包粽子记录</strong>
            记录每天包了多少个、什么口味、哪个人包的
            <div class="empty-action">
              <button type="button" class="apple-btn apple-btn-blue apple-btn-sm" data-trigger-prod-modal="1">+ 立即记一笔包粽子</button>
            </div>
          </div>`;
        return;
      }

      const groups = {};
      filtered.forEach((p) => {
        if (!groups[p.date]) groups[p.date] = [];
        groups[p.date].push(p);
      });

      box.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((date) => {
        const items = groups[date];
        const daySum = items.reduce((s, p) => s + Number(p.quantity), 0);
        return `
          <div class="day-group">
            <div class="day-header">
              <span>${date}</span>
              <span>当日合计 ${fmtNum(daySum)} 个</span>
            </div>
            <div class="apple-card list-card">
              ${items.map((p) => `
                <div class="row-item" data-edit-prod="${p.id}">
                  <div class="row-left">
                    <div class="row-icon icon-zongzi">粽</div>
                    <div class="row-main">
                      <div class="row-title-line">
                        <span class="row-title">${escapeHtml(p.flavor)}</span>
                        <span class="tag-badge blue">${escapeHtml(p.worker)}</span>
                      </div>
                      <div class="row-sub">${escapeHtml(p.note || '点击可修改数量或删除')}</div>
                    </div>
                  </div>
                  <div class="row-right">
                    <div class="row-amount text-green">${fmtNum(p.quantity)} 个</div>
                    <div class="row-date">${p.date.slice(5)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }).join('');
    } else if (ui.prodTab === 'byWorker') {
      if (!monthLogs.length) {
        box.innerHTML = `<div class="apple-card empty-box"><strong>本月暂无人员产量数据</strong></div>`;
        return;
      }
      const map = {};
      monthLogs.forEach((p) => {
        const w = p.worker || '未署名';
        if (!map[w]) map[w] = { total: 0, flavors: {} };
        map[w].total += Number(p.quantity);
        map[w].flavors[p.flavor] = (map[w].flavors[p.flavor] || 0) + Number(p.quantity);
      });
      box.innerHTML = Object.entries(map).sort((a, b) => b[1].total - a[1].total).map(([worker, info]) => {
        const pct = monthQty > 0 ? ((info.total / monthQty) * 100).toFixed(1) : '0.0';
        const breakdown = Object.entries(info.flavors).sort((a, b) => b[1] - a[1]).map(([f, q]) => `${f} ${fmtNum(q)}个`).join(' · ');
        return `
          <div class="item-card">
            <div class="item-card-top">
              <div>
                <div class="item-card-title">${escapeHtml(worker)} <span class="tag-badge green">占 ${pct}%</span></div>
                <div class="item-card-sub">${escapeHtml(breakdown)}</div>
              </div>
              <div class="row-amount text-green">${fmtNum(info.total)} 个</div>
            </div>
            <div class="progress-track"><div class="progress-bar" style="width:${pct}%;background:var(--green);"></div></div>
          </div>
        `;
      }).join('');
    } else {
      if (!monthLogs.length) {
        box.innerHTML = `<div class="apple-card empty-box"><strong>本月暂无口味产量数据</strong></div>`;
        return;
      }
      const map = {};
      monthLogs.forEach((p) => {
        const f = p.flavor || '其他口味';
        if (!map[f]) map[f] = { total: 0, workers: {} };
        map[f].total += Number(p.quantity);
        map[f].workers[p.worker] = (map[f].workers[p.worker] || 0) + Number(p.quantity);
      });
      box.innerHTML = Object.entries(map).sort((a, b) => b[1].total - a[1].total).map(([flavor, info]) => {
        const pct = monthQty > 0 ? ((info.total / monthQty) * 100).toFixed(1) : '0.0';
        const breakdown = Object.entries(info.workers).sort((a, b) => b[1] - a[1]).map(([w, q]) => `${w} ${fmtNum(q)}个`).join(' · ');
        return `
          <div class="item-card">
            <div class="item-card-top">
              <div>
                <div class="item-card-title">${escapeHtml(flavor)} <span class="tag-badge blue">占 ${pct}%</span></div>
                <div class="item-card-sub">${escapeHtml(breakdown)}</div>
              </div>
              <div class="row-amount text-blue">${fmtNum(info.total)} 个</div>
            </div>
            <div class="progress-track"><div class="progress-bar" style="width:${pct}%;"></div></div>
          </div>
        `;
      }).join('');
    }
  }

  // ==================== 报表页 ====================

  function renderReportsView() {
    document.querySelectorAll('#reportModeTabs .seg-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.reportMode === ui.reportMode);
    });

    const isYear = ui.reportMode === 'year';
    const prefix = isYear ? ui.selectedMonth.slice(0, 4) : ui.selectedMonth;
    const label = isYear ? `${prefix}年` : fmtMonthCN(ui.selectedMonth);

    const periodTxs = data.transactions.filter((t) => (t.date || '').startsWith(prefix) && t.type !== 'transfer');
    const incTxs = periodTxs.filter((t) => t.type === 'income');
    const expTxs = periodTxs.filter((t) => t.type === 'expense');
    const totalInc = incTxs.reduce((s, t) => s + Number(t.amount), 0);
    const totalExp = expTxs.reduce((s, t) => s + Number(t.amount), 0);
    const net = totalInc - totalExp;
    const rate = totalInc > 0 ? `${((net / totalInc) * 100).toFixed(1)}%` : '--';

    const zongziSum = data.productionLogs.filter((p) => (p.date || '').startsWith(prefix)).reduce((s, p) => s + Number(p.quantity), 0);

    document.getElementById('reportProfitCard').innerHTML = `
      <div class="card-title-row">
        <span class="card-title" style="margin-bottom:0;">${label}经营概览</span>
        <span class="subtle-tag">结余率 ${rate} · 产粽 ${fmtNum(zongziSum)} 个</span>
      </div>
      <div class="three-col-kpi">
        <div class="kpi-cell">
          <div class="kpi-cell-label">总收入</div>
          <div class="kpi-cell-val text-green">${fmtMoney(totalInc)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-cell-label">总支出</div>
          <div class="kpi-cell-val text-red">${fmtMoney(totalExp)}</div>
        </div>
        <div class="kpi-cell">
          <div class="kpi-cell-label">净结余</div>
          <div class="kpi-cell-val ${net < 0 ? 'text-red' : ''}">${fmtMoney(net, true)}</div>
        </div>
      </div>
    `;

    const months = [];
    if (isYear) {
      const y = ui.selectedMonth.slice(0, 4);
      document.getElementById('trendChartTitle').textContent = `${y}年各月收支对比`;
      for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
    } else {
      document.getElementById('trendChartTitle').textContent = '近 6 个月收支趋势';
      for (let i = -5; i <= 0; i++) months.push(shiftMonth(ui.selectedMonth, i));
    }

    const series = months.map((ym) => {
      const list = data.transactions.filter((t) => (t.date || '').startsWith(ym));
      return {
        label: `${Number(ym.slice(5))}月`,
        inc: list.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0),
        exp: list.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0)
      };
    });

    const maxVal = Math.max(1, ...series.flatMap((s) => [s.inc, s.exp]));
    const svgW = Math.max(310, series.length * 46);
    const bars = series.map((s, idx) => {
      const x = idx * 46 + 12;
      const incH = Math.round((s.inc / maxVal) * 96);
      const expH = Math.round((s.exp / maxVal) * 96);
      return `
        <g>
          <rect x="${x}" y="${112 - incH}" width="11" height="${incH}" rx="4" fill="#1d9a4c" />
          <rect x="${x + 13}" y="${112 - expH}" width="11" height="${expH}" rx="4" fill="#d70015" />
          <text x="${x + 12}" y="132" text-anchor="middle" font-size="10.5" fill="#6e6e73">${s.label}</text>
        </g>
      `;
    }).join('');

    document.getElementById('trendChartBox').innerHTML = `
      <div style="display:flex;gap:14px;font-size:11.5px;color:var(--text-secondary);margin-bottom:6px;">
        <span><i style="display:inline-block;width:8px;height:8px;background:#1d9a4c;border-radius:2px;margin-right:4px;"></i>收入</span>
        <span><i style="display:inline-block;width:8px;height:8px;background:#d70015;border-radius:2px;margin-right:4px;"></i>支出</span>
      </div>
      <svg width="${svgW}" height="142" viewBox="0 0 ${svgW} 142">
        <line x1="4" y1="112" x2="${svgW - 4}" y2="112" stroke="rgba(0,0,0,0.07)" stroke-width="1" />
        ${bars}
      </svg>
    `;

    renderCategoryBars('expenseBreakdownList', expTxs, totalExp, 'var(--red)');
    renderCategoryBars('incomeBreakdownList', incTxs, totalInc, 'var(--green)');

    const invDefs = [
      { key: 'special', label: '专票', cls: 'text-blue' },
      { key: 'normal', label: '普票', cls: 'text-orange' },
      { key: 'none', label: '无票', cls: '' }
    ];
    document.getElementById('invoiceSummaryGrid').innerHTML = invDefs.map((d) => {
      const matched = periodTxs.filter((t) => (t.invoiceType || 'none') === d.key);
      const sum = matched.reduce((s, t) => s + Number(t.amount), 0);
      return `
        <div class="kpi-cell">
          <div class="kpi-cell-label">${d.label} (${matched.length}笔)</div>
          <div class="kpi-cell-val ${d.cls}" style="font-size:13.5px;">${fmtMoney(sum)}</div>
        </div>
      `;
    }).join('');
  }

  function renderCategoryBars(elId, txs, total, color) {
    const el = document.getElementById(elId);
    if (!txs.length || total <= 0) {
      el.innerHTML = `<div class="helper-text" style="margin:0;text-align:center;padding:8px 0;">暂无数据</div>`;
      return;
    }
    const map = {};
    txs.forEach((t) => {
      const k = t.category || '未分类';
      map[k] = (map[k] || 0) + Number(t.amount);
    });
    el.innerHTML = Object.entries(map).sort((a, b) => b[1] - a[1]).map(([cat, amt]) => {
      const pct = ((amt / total) * 100).toFixed(1);
      return `
        <div class="bar-row">
          <div class="bar-row-head">
            <span>${escapeHtml(cat)} <small style="color:var(--text-secondary)">${pct}%</small></span>
            <strong>${fmtMoney(amt)}</strong>
          </div>
          <div class="progress-track" style="margin:4px 0 0;">
            <div class="progress-bar" style="width:${pct}%;background:${color};"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== 设置页 ====================

  function renderSettingsView() {
    const balances = computeAccountBalances();
    document.getElementById('settingsAccountsList').innerHTML = data.accounts.map((a) => `
      <div class="stack-row">
        <div>
          <strong>${escapeHtml(a.name)}</strong>
          <div class="row-date">${ACCOUNT_TYPE_LABELS[a.type] || '账户'} · 当前余额 ${fmtMoney(balances[a.id] || 0)}</div>
        </div>
        <button type="button" class="apple-btn apple-btn-gray apple-btn-sm" data-edit-account="${a.id}">修改余额</button>
      </div>
    `).join('');

    document.getElementById('settingsWorkersList').innerHTML = data.workers.map((w) => `
      <span class="manage-chip blue">${escapeHtml(w)} <button type="button" data-del-worker="${escapeHtml(w)}" aria-label="删除">×</button></span>
    `).join('');

    document.getElementById('settingsFlavorsList').innerHTML = data.flavors.map((f) => `
      <span class="manage-chip green">${escapeHtml(f)} <button type="button" data-del-flavor="${escapeHtml(f)}" aria-label="删除">×</button></span>
    `).join('');

    const incChips = data.categories.income.map((c) => `
      <span class="manage-chip green">收·${escapeHtml(c)} <button type="button" data-del-cat="income" data-cat-name="${escapeHtml(c)}">×</button></span>
    `);
    const expChips = data.categories.expense.map((c) => `
      <span class="manage-chip red">支·${escapeHtml(c)} <button type="button" data-del-cat="expense" data-cat-name="${escapeHtml(c)}">×</button></span>
    `);
    document.getElementById('settingsCategoriesList').innerHTML = [...incChips, ...expChips].join('');
  }

  // ==================== 导航与弹窗控制 ====================

  function switchTab(tab) {
    ui.activeTab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    const target = document.getElementById(`view-${tab}`);
    if (target) target.classList.add('active');
    document.querySelectorAll('.tab-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.tab === tab);
    });
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openSheet(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeSheet(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function setSheetMode(mode) {
    ui.sheetMode = mode;
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((b) => {
      b.classList.toggle('active', b.dataset.sheetMode === mode);
    });
    document.getElementById('entryForm').classList.toggle('hidden', mode !== 'money');
    document.getElementById('productionForm').classList.toggle('hidden', mode !== 'zongzi');
  }

  function populateEntrySelects(type) {
    const list = (type === 'income' || type === 'ar') ? data.categories.income : data.categories.expense;
    document.getElementById('entryCategory').innerHTML = list.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');
    const accOpts = data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    document.getElementById('entryAccount').innerHTML = accOpts;
    document.getElementById('entryToAccount').innerHTML = accOpts;
    if (data.accounts.length > 1) document.getElementById('entryToAccount').selectedIndex = 1;
  }

  function setEntryTypeUI(type) {
    ui.entryType = type;
    document.querySelectorAll('#entryTypeTabs .type-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.type === type);
    });
    populateEntrySelects(type);

    const isTr = type === 'transfer';
    const isArAp = type === 'ar' || type === 'ap';
    document.getElementById('fieldCategory').classList.toggle('hidden', isTr);
    document.getElementById('fieldAccount').classList.toggle('hidden', isArAp);
    document.getElementById('fieldToAccount').classList.toggle('hidden', !isTr);
    document.getElementById('fieldContact').classList.toggle('hidden', isTr);
    document.getElementById('fieldDueDate').classList.toggle('hidden', !isArAp);
    document.getElementById('fieldInvoiceType').classList.toggle('hidden', isTr);
    document.getElementById('fieldInvoiceNo').classList.toggle('hidden', isTr);
    document.getElementById('entryAccountLabel').textContent = isTr ? '转出账户' : '资金账户';
  }

  function renderZongziFormPills(selectedFlavor, selectedWorker) {
    const flavors = [...data.flavors];
    if (selectedFlavor && !flavors.includes(selectedFlavor)) flavors.unshift(selectedFlavor);
    const activeFlavor = selectedFlavor || flavors[0] || '鲜肉粽';
    document.getElementById('prodFlavorValue').value = activeFlavor;

    document.getElementById('prodFlavorPills').innerHTML = flavors.map((f) => `
      <button type="button" class="choice-pill ${f === activeFlavor ? 'selected' : ''}" data-pick-flavor="${escapeHtml(f)}">${escapeHtml(f)}</button>
    `).join('');

    const workers = [...data.workers];
    data.productionLogs.forEach((p) => {
      if (p.worker && !workers.includes(p.worker)) workers.push(p.worker);
    });

    document.getElementById('prodWorkerPills').innerHTML = workers.map((w) => `
      <button type="button" class="choice-pill ${w === selectedWorker ? 'selected' : ''}" data-pick-worker="${escapeHtml(w)}">${escapeHtml(w)}</button>
    `).join('');
  }

  function resetMoneyForm(defaultType = 'expense') {
    ui.editingSource = null;
    document.getElementById('entryId').value = '';
    document.getElementById('entryAmount').value = '';
    document.getElementById('entryDate').value = todayStr();
    document.getElementById('entryDueDate').value = '';
    document.getElementById('entryContact').value = '';
    document.getElementById('entryInvoiceType').value = 'none';
    document.getElementById('entryInvoiceNo').value = '';
    document.getElementById('entryNote').value = '';
    document.getElementById('deleteEntryBtn').classList.add('hidden');
    document.querySelectorAll('#entryTypeTabs .type-pill').forEach((b) => { b.disabled = false; });
    setEntryTypeUI(defaultType);
  }

  function resetZongziForm() {
    document.getElementById('prodId').value = '';
    document.getElementById('prodQuantity').value = '';
    document.getElementById('prodDate').value = todayStr();
    document.getElementById('prodNote').value = '';
    const defaultWorker = data.workers[0] || '';
    document.getElementById('prodWorker').value = defaultWorker;
    document.getElementById('deleteProdBtn').classList.add('hidden');
    renderZongziFormPills(data.flavors[0], defaultWorker);
  }

  function openQuickRecord(mode = 'money', moneyType = 'expense') {
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((b) => { b.disabled = false; });
    resetMoneyForm(moneyType);
    resetZongziForm();
    setSheetMode(mode);
    openSheet('recordModal');
  }

  function openEditTx(txId) {
    const tx = data.transactions.find((t) => t.id === txId);
    if (!tx) return;
    ui.editingSource = 'tx';
    resetZongziForm();
    setSheetMode('money');
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((b) => {
      b.disabled = b.dataset.sheetMode !== 'money';
    });
    document.getElementById('entryId').value = tx.id;
    setEntryTypeUI(tx.type);
    document.querySelectorAll('#entryTypeTabs .type-pill').forEach((b) => {
      b.disabled = (b.dataset.type === 'ar' || b.dataset.type === 'ap');
    });
    document.getElementById('entryAmount').value = tx.amount;
    document.getElementById('entryDate').value = tx.date;
    if (tx.category) document.getElementById('entryCategory').value = tx.category;
    if (tx.accountId) document.getElementById('entryAccount').value = tx.accountId;
    if (tx.toAccountId) document.getElementById('entryToAccount').value = tx.toAccountId;
    document.getElementById('entryContact').value = tx.contact || '';
    document.getElementById('entryInvoiceType').value = tx.invoiceType || 'none';
    document.getElementById('entryInvoiceNo').value = tx.invoiceNo || '';
    document.getElementById('entryNote').value = tx.note || '';
    document.getElementById('deleteEntryBtn').classList.remove('hidden');
    openSheet('recordModal');
  }

  function openEditArAp(itemId) {
    const item = data.arApItems.find((i) => i.id === itemId);
    if (!item) return;
    ui.editingSource = 'arap';
    resetZongziForm();
    setSheetMode('money');
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((b) => {
      b.disabled = b.dataset.sheetMode !== 'money';
    });
    document.getElementById('entryId').value = item.id;
    setEntryTypeUI(item.type);
    document.querySelectorAll('#entryTypeTabs .type-pill').forEach((b) => {
      b.disabled = b.dataset.type !== item.type;
    });
    document.getElementById('entryAmount').value = item.amount;
    document.getElementById('entryDate').value = item.date;
    document.getElementById('entryDueDate').value = item.dueDate || '';
    if (item.category) document.getElementById('entryCategory').value = item.category;
    document.getElementById('entryContact').value = item.contact || '';
    document.getElementById('entryInvoiceType').value = item.invoiceType || 'none';
    document.getElementById('entryInvoiceNo').value = item.invoiceNo || '';
    document.getElementById('entryNote').value = item.note || '';
    document.getElementById('deleteEntryBtn').classList.remove('hidden');
    openSheet('recordModal');
  }

  function openEditProd(prodId) {
    const item = data.productionLogs.find((p) => p.id === prodId);
    if (!item) return;
    resetMoneyForm('expense');
    setSheetMode('zongzi');
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((b) => {
      b.disabled = b.dataset.sheetMode !== 'zongzi';
    });
    document.getElementById('prodId').value = item.id;
    document.getElementById('prodQuantity').value = item.quantity;
    document.getElementById('prodDate').value = item.date;
    document.getElementById('prodWorker').value = item.worker || '';
    document.getElementById('prodNote').value = item.note || '';
    renderZongziFormPills(item.flavor, item.worker);
    document.getElementById('deleteProdBtn').classList.remove('hidden');
    openSheet('recordModal');
  }

  function openSettleSheet(itemId) {
    const item = data.arApItems.find((i) => i.id === itemId);
    if (!item) return;
    const remain = Math.max(0, Number(item.amount) - (Number(item.settledAmount) || 0));
    const isAr = item.type === 'ar';
    document.getElementById('settleModalTitle').textContent = isAr ? '核销应收收款' : '核销应付付款';
    document.getElementById('settleItemId').value = item.id;
    document.getElementById('settleInfoBox').innerHTML = `
      <strong>${escapeHtml(item.contact || '往来单位')}</strong> · ${escapeHtml(item.category || '')}<br />
      总额 ${fmtMoney(item.amount)}，已核销 ${fmtMoney(item.settledAmount || 0)}，剩余待核销 <strong>${fmtMoney(remain)}</strong>
    `;
    document.getElementById('settleAmount').value = remain.toFixed(2);
    document.getElementById('settleDate').value = todayStr();
    document.getElementById('settleAccount').innerHTML = data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    document.getElementById('settleNote').value = '';
    openSheet('settleModal');
  }

  function openAccountSheet(accountId = null) {
    const acc = accountId ? data.accounts.find((a) => a.id === accountId) : null;
    document.getElementById('accountModalTitle').textContent = acc ? '修改账户与余额' : '新增资金账户';
    document.getElementById('accountId').value = acc ? acc.id : '';
    document.getElementById('accountName').value = acc ? acc.name : '';
    document.getElementById('accountType').value = acc ? acc.type : 'bank';
    document.getElementById('accountInitial').value = acc ? acc.initialBalance : 0;
    document.getElementById('deleteAccountBtn').classList.toggle('hidden', !acc || data.accounts.length <= 1);
    openSheet('accountModal');
  }

  function openContactSheet(contactId = null) {
    const ct = contactId ? data.contacts.find((c) => c.id === contactId) : null;
    document.getElementById('contactModalTitle').textContent = ct ? '编辑往来单位' : '新增往来单位';
    document.getElementById('contactId').value = ct ? ct.id : '';
    document.getElementById('contactName').value = ct ? ct.name : '';
    document.getElementById('contactRole').value = ct ? ct.role : 'customer';
    document.getElementById('contactPhone').value = ct ? ct.phone || '' : '';
    document.getElementById('contactNote').value = ct ? ct.note || '' : '';
    document.getElementById('deleteContactBtn').classList.toggle('hidden', !ct);
    openSheet('contactModal');
  }

  // ==================== 导出与示例 ====================

  function downloadBlob(content, filename, mime) {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function csvEscape(v) {
    const s = String(v === undefined || v === null ? '' : v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function exportLedgerCsv() {
    if (!data.transactions.length) { showToast('暂无账目流水可导出'); return; }
    const header = ['日期', '类型', '分类', '金额', '资金账户', '转入账户', '往来单位', '发票类型', '发票/凭证号', '备注'];
    const tMap = { income: '收入', expense: '支出', transfer: '内部转账' };
    const rows = [...data.transactions].sort((a, b) => b.date.localeCompare(a.date)).map((t) => [
      t.date, tMap[t.type] || t.type, t.category || '', Number(t.amount).toFixed(2),
      getAccountName(t.accountId), t.toAccountId ? getAccountName(t.toAccountId) : '',
      t.contact || '', t.type === 'transfer' ? '' : (INVOICE_LABELS[t.invoiceType] || '无票'),
      t.invoiceNo || '', t.note || ''
    ].map(csvEscape).join(','));
    downloadBlob('\uFEFF' + [header.join(','), ...rows].join('\r\n'), `${data.companyName}-账目流水-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
    showToast('已导出账目 Excel');
  }

  function exportProductionCsv() {
    if (!data.productionLogs.length) { showToast('暂无包粽子记录可导出'); return; }
    const header = ['日期', '包粽人', '口味', '数量(个)', '备注'];
    const rows = [...data.productionLogs].sort((a, b) => b.date.localeCompare(a.date)).map((p) =>
      [p.date, p.worker, p.flavor, p.quantity, p.note || ''].map(csvEscape).join(',')
    );
    downloadBlob('\uFEFF' + [header.join(','), ...rows].join('\r\n'), `${data.companyName}-包粽子记录-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
    showToast('已导出包粽子 Excel');
  }

  function exportArApCsv() {
    if (!data.arApItems.length) { showToast('暂无应收应付可导出'); return; }
    const header = ['登记日期', '类型', '往来单位', '分类', '总额', '已核销', '未结余额', '约定结清日', '状态', '备注'];
    const rows = data.arApItems.map((i) => {
      const remain = Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0));
      return [
        i.date, i.type === 'ar' ? '应收' : '应付', i.contact || '', i.category || '',
        Number(i.amount).toFixed(2), Number(i.settledAmount || 0).toFixed(2), remain.toFixed(2),
        i.dueDate || '', i.status === 'settled' ? '已结清' : '未结清', i.note || ''
      ].map(csvEscape).join(',');
    });
    downloadBlob('\uFEFF' + [header.join(','), ...rows].join('\r\n'), `${data.companyName}-应收应付-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
    showToast('已导出应收应付 Excel');
  }

  function loadDemoData() {
    const ym = currentMonthStr();
    const today = todayStr();
    const prevYm = shiftMonth(ym, -1);
    data = {
      companyName: '锦糯香',
      accounts: [
        { id: 'acc_bank', name: '对公基本户', type: 'bank', initialBalance: 68000 },
        { id: 'acc_wechat', name: '微信收款', type: 'wechat', initialBalance: 14500 },
        { id: 'acc_alipay', name: '支付宝', type: 'alipay', initialBalance: 7200 },
        { id: 'acc_cash', name: '现金备用金', type: 'cash', initialBalance: 2800 }
      ],
      categories: JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
      flavors: [...DEFAULT_FLAVORS],
      workers: ['张阿姨', '李阿姨', '王师傅', '陈大姐'],
      contacts: [
        { id: 'ct_1', name: '江南糯米原料厂', role: 'supplier', phone: '13800138001', note: '圆糯米供货' },
        { id: 'ct_2', name: '悦享商超连锁', role: 'customer', phone: '13900139002', note: '月结30天' },
        { id: 'ct_3', name: '绿竹粽叶合作社', role: 'supplier', phone: '13700137003', note: '高山粽叶' }
      ],
      transactions: [
        { id: uid('tx'), type: 'income', amount: 28600, date: `${ym}-05`, category: '团购礼盒', accountId: 'acc_bank', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'FP-1205', note: '礼盒订单首付款', createdAt: '09:30' },
        { id: uid('tx'), type: 'expense', amount: 9200, date: `${ym}-06`, category: '糯米/原料采购', accountId: 'acc_bank', contact: '江南糯米原料厂', invoiceType: 'normal', invoiceNo: 'CG-1206', note: '圆糯米2吨', createdAt: '11:00' },
        { id: uid('tx'), type: 'expense', amount: 3400, date: `${ym}-09`, category: '粽叶/包装采购', accountId: 'acc_wechat', contact: '绿竹粽叶合作社', invoiceType: 'none', invoiceNo: '', note: '粽叶与真空袋', createdAt: '14:20' },
        { id: uid('tx'), type: 'income', amount: 6850, date: today, category: '粽子零售', accountId: 'acc_wechat', contact: '', invoiceType: 'none', invoiceNo: '', note: '门店今日零售', createdAt: '18:00' },
        { id: uid('tx'), type: 'income', amount: 24000, date: `${prevYm}-18`, category: '主营业务收入', accountId: 'acc_bank', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'FP-1118', note: '上月供货结算', createdAt: '10:00' },
        { id: uid('tx'), type: 'expense', amount: 12500, date: `${prevYm}-25`, category: '员工工资', accountId: 'acc_bank', contact: '', invoiceType: 'none', invoiceNo: '', note: '包粽计件工资发放', createdAt: '16:00' }
      ],
      arApItems: [
        { id: uid('ar'), type: 'ar', amount: 16800, settledAmount: 5000, status: 'pending', date: `${ym}-10`, dueDate: `${ym}-31`, category: '团购礼盒', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'HT-1210', note: '验收后结清尾款' },
        { id: uid('ap'), type: 'ap', amount: 4800, settledAmount: 0, status: 'pending', date: `${ym}-12`, dueDate: `${ym}-28`, category: '糯米/原料采购', contact: '江南糯米原料厂', invoiceType: 'normal', invoiceNo: 'CG-1212', note: '月底统一结清' }
      ],
      productionLogs: [
        { id: uid('pr'), date: today, worker: '张阿姨', flavor: '蛋黄鲜肉粽', quantity: 260, note: '180g礼盒装', createdAt: '11:30' },
        { id: uid('pr'), date: today, worker: '李阿姨', flavor: '鲜肉粽', quantity: 310, note: '门店热销', createdAt: '12:00' },
        { id: uid('pr'), date: today, worker: '王师傅', flavor: '蜜枣粽', quantity: 220, note: '真空装', createdAt: '15:10' },
        { id: uid('pr'), date: `${ym}-12`, worker: '张阿姨', flavor: '板栗鲜肉粽', quantity: 240, note: '商超订单', createdAt: '16:00' },
        { id: uid('pr'), date: `${ym}-12`, worker: '陈大姐', flavor: '红豆沙粽', quantity: 190, note: '', createdAt: '16:30' }
      ]
    };
    ui.selectedMonth = ym;
    saveData();
    renderAll();
    showToast('已载入锦糯香示例数据');
  }

  // ==================== 事件绑定 ====================

  function bindEvents() {
    // 底部 4 个对称标签切换
    document.querySelectorAll('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    // 正中央「+」按钮：在包粽子页默认打开「记包粽子」，其他页默认打开「记一笔账」
    document.getElementById('centerPlusBtn').addEventListener('click', () => {
      openQuickRecord(ui.activeTab === 'production' ? 'zongzi' : 'money', 'expense');
    });

    // 顶栏设置与月份控制
    document.getElementById('openSettingsBtn').addEventListener('click', () => switchTab('settings'));
    document.getElementById('prevMonthBtn').addEventListener('click', () => {
      ui.selectedMonth = shiftMonth(ui.selectedMonth, -1);
      renderAll();
    });
    document.getElementById('nextMonthBtn').addEventListener('click', () => {
      ui.selectedMonth = shiftMonth(ui.selectedMonth, 1);
      renderAll();
    });
    document.getElementById('currentMonthBtn').addEventListener('click', () => {
      ui.selectedMonth = currentMonthStr();
      renderAll();
      showToast(`已回到 ${fmtMonthCN(ui.selectedMonth)}`);
    });

    // 金额隐私切换
    document.getElementById('togglePrivacyBtn').addEventListener('click', () => {
      ui.hideAmounts = !ui.hideAmounts;
      renderAll();
    });

    // 首页 Bento 快捷操作
    document.getElementById('dashRecordZongziBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      openQuickRecord('zongzi');
    });
    document.getElementById('bentoZongziCard').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      switchTab('production');
    });
    document.getElementById('dashGoArApBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      ui.ledgerSub = 'arap';
      switchTab('ledger');
      renderLedgerView();
    });
    document.getElementById('bentoArApCard').addEventListener('click', (e) => {
      if (e.target.closest('button')) return;
      ui.ledgerSub = 'arap';
      switchTab('ledger');
      renderLedgerView();
    });
    document.getElementById('dashManageAccountsBtn').addEventListener('click', () => switchTab('settings'));

    // 包粽子页主按钮
    document.getElementById('openProdRecordBtn').addEventListener('click', () => openQuickRecord('zongzi'));

    // 账本页子分段与筛选
    document.querySelectorAll('#ledgerSubTabs .seg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.ledgerSub = btn.dataset.ledgerSub;
        renderLedgerView();
      });
    });
    document.getElementById('ledgerSearch').addEventListener('input', renderLedgerFlow);
    document.querySelectorAll('#ledgerTypePills .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.txFilter = btn.dataset.txFilter;
        renderLedgerFlow();
      });
    });
    document.querySelectorAll('#arapFilterPills .filter-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.arapFilter = btn.dataset.arapFilter;
        renderLedgerArAp();
      });
    });
    document.getElementById('addArApQuickBtn').addEventListener('click', () => {
      openQuickRecord('money', ui.arapFilter === 'ap' ? 'ap' : 'ar');
    });
    document.getElementById('addContactBtn').addEventListener('click', () => openContactSheet(null));

    // 包粽子页子分段与筛选
    document.querySelectorAll('#prodSubTabs .seg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.prodTab = btn.dataset.prodTab;
        renderProductionView();
      });
    });
    document.getElementById('prodWorkerFilter').addEventListener('change', renderProductionView);
    document.getElementById('prodFlavorFilter').addEventListener('change', renderProductionView);

    // 报表分段
    document.querySelectorAll('#reportModeTabs .seg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.reportMode = btn.dataset.reportMode;
        renderReportsView();
      });
    });

    // 弹窗顶部模式切换（记一笔账 <-> 记包粽子）
    document.querySelectorAll('#sheetModeSwitch .seg-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!btn.disabled) setSheetMode(btn.dataset.sheetMode);
      });
    });

    // 账目类型切换
    document.querySelectorAll('#entryTypeTabs .type-pill').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!btn.disabled) setEntryTypeUI(btn.dataset.type);
      });
    });

    // 包粽子弹窗内快捷加数按钮
    document.querySelectorAll('[data-add-qty]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const input = document.getElementById('prodQuantity');
        const cur = parseInt(input.value, 10) || 0;
        input.value = cur + parseInt(btn.dataset.addQty, 10);
      });
    });
    document.getElementById('clearQtyBtn').addEventListener('click', () => {
      document.getElementById('prodQuantity').value = '';
      document.getElementById('prodQuantity').focus();
    });

    // 包粽子弹窗内直接新增口味 / 人员
    document.getElementById('inlineAddFlavorBtn').addEventListener('click', () => {
      const name = prompt('请输入新粽子口味（如：紫米八宝粽）');
      if (!name || !name.trim()) return;
      const trimmed = name.trim();
      if (!data.flavors.includes(trimmed)) data.flavors.push(trimmed);
      saveData();
      renderZongziFormPills(trimmed, document.getElementById('prodWorker').value.trim());
      renderSettingsView();
    });
    document.getElementById('inlineAddWorkerBtn').addEventListener('click', () => {
      const name = prompt('请输入包粽人姓名（如：赵阿姨）');
      if (!name || !name.trim()) return;
      const trimmed = name.trim();
      ensureWorkerExists(trimmed);
      saveData();
      document.getElementById('prodWorker').value = trimmed;
      renderZongziFormPills(document.getElementById('prodFlavorValue').value, trimmed);
      renderSettingsView();
    });
    document.getElementById('prodWorker').addEventListener('input', (e) => {
      const val = e.target.value.trim();
      document.querySelectorAll('#prodWorkerPills [data-pick-worker]').forEach((pill) => {
        pill.classList.toggle('selected', pill.dataset.pickWorker === val);
      });
    });

    // 关闭弹窗
    document.querySelectorAll('[data-close-sheet]').forEach((btn) => {
      btn.addEventListener('click', () => closeSheet(btn.dataset.closeSheet));
    });
    document.querySelectorAll('.sheet-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.add('hidden');
      });
    });

    // 提交包粽子表单
    document.getElementById('productionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('prodId').value;
      const quantity = parseInt(document.getElementById('prodQuantity').value, 10);
      const flavor = document.getElementById('prodFlavorValue').value || data.flavors[0] || '鲜肉粽';
      const worker = document.getElementById('prodWorker').value.trim();
      const date = document.getElementById('prodDate').value || todayStr();
      const note = document.getElementById('prodNote').value.trim();

      if (!quantity || quantity <= 0) {
        showToast('请填写大于 0 的粽子数量');
        return;
      }
      if (!worker) {
        showToast('请选择或填写包粽人姓名');
        return;
      }

      ensureWorkerExists(worker);
      const record = {
        id: id || uid('pr'),
        date,
        worker,
        flavor,
        quantity,
        note,
        createdAt: new Date().toTimeString().slice(0, 8)
      };

      if (id) {
        const idx = data.productionLogs.findIndex((p) => p.id === id);
        if (idx >= 0) data.productionLogs[idx] = { ...data.productionLogs[idx], ...record };
      } else {
        data.productionLogs.push(record);
      }

      saveData();
      closeSheet('recordModal');
      renderAll();
      showToast(id ? '包粽记录已修改' : `已记：${worker} · ${flavor} ${quantity}个`);
    });

    document.getElementById('deleteProdBtn').addEventListener('click', () => {
      const id = document.getElementById('prodId').value;
      if (!id || !confirm('确定删除这条包粽子记录吗？')) return;
      data.productionLogs = data.productionLogs.filter((p) => p.id !== id);
      saveData();
      closeSheet('recordModal');
      renderAll();
      showToast('已删除记录');
    });

    // 提交账目表单
    document.getElementById('entryForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('entryId').value;
      const type = ui.entryType;
      const amount = Number(document.getElementById('entryAmount').value);
      const date = document.getElementById('entryDate').value || todayStr();
      if (!amount || amount <= 0) {
        showToast('请输入正确的金额');
        return;
      }

      if (type === 'transfer') {
        const fromAcc = document.getElementById('entryAccount').value;
        const toAcc = document.getElementById('entryToAccount').value;
        if (fromAcc === toAcc) {
          showToast('转出和转入账户不能相同');
          return;
        }
        const record = {
          id: id || uid('tx'),
          type: 'transfer',
          amount,
          date,
          accountId: fromAcc,
          toAccountId: toAcc,
          note: document.getElementById('entryNote').value.trim(),
          createdAt: new Date().toTimeString().slice(0, 8)
        };
        if (id) {
          const idx = data.transactions.findIndex((t) => t.id === id);
          if (idx >= 0) data.transactions[idx] = { ...data.transactions[idx], ...record };
        } else {
          data.transactions.push(record);
        }
      } else if (type === 'ar' || type === 'ap') {
        const contact = document.getElementById('entryContact').value.trim();
        ensureContactExists(contact, type === 'ar' ? 'customer' : 'supplier');
        const record = {
          id: id || uid(type),
          type,
          amount,
          date,
          dueDate: document.getElementById('entryDueDate').value || '',
          category: document.getElementById('entryCategory').value,
          contact,
          invoiceType: document.getElementById('entryInvoiceType').value,
          invoiceNo: document.getElementById('entryInvoiceNo').value.trim(),
          note: document.getElementById('entryNote').value.trim()
        };
        if (id) {
          const idx = data.arApItems.findIndex((i) => i.id === id);
          if (idx >= 0) {
            const old = data.arApItems[idx];
            const settled = Number(old.settledAmount) || 0;
            data.arApItems[idx] = { ...old, ...record, status: settled >= amount ? 'settled' : 'pending' };
          }
        } else {
          data.arApItems.push({ ...record, settledAmount: 0, status: 'pending' });
        }
      } else {
        const contact = document.getElementById('entryContact').value.trim();
        ensureContactExists(contact, type === 'income' ? 'customer' : 'supplier');
        const record = {
          id: id || uid('tx'),
          type,
          amount,
          date,
          category: document.getElementById('entryCategory').value,
          accountId: document.getElementById('entryAccount').value,
          contact,
          invoiceType: document.getElementById('entryInvoiceType').value,
          invoiceNo: document.getElementById('entryInvoiceNo').value.trim(),
          note: document.getElementById('entryNote').value.trim(),
          createdAt: new Date().toTimeString().slice(0, 8)
        };
        if (id) {
          const idx = data.transactions.findIndex((t) => t.id === id);
          if (idx >= 0) data.transactions[idx] = { ...data.transactions[idx], ...record };
        } else {
          data.transactions.push(record);
        }
      }

      saveData();
      closeSheet('recordModal');
      renderAll();
      showToast(id ? '账目已更新' : '记账成功');
    });

    document.getElementById('deleteEntryBtn').addEventListener('click', () => {
      const id = document.getElementById('entryId').value;
      if (!id || !confirm('确定删除这条账目记录吗？')) return;
      if (ui.editingSource === 'arap') data.arApItems = data.arApItems.filter((i) => i.id !== id);
      else data.transactions = data.transactions.filter((t) => t.id !== id);
      saveData();
      closeSheet('recordModal');
      renderAll();
      showToast('已删除');
    });

    // 核销提交
    document.getElementById('settleForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const itemId = document.getElementById('settleItemId').value;
      const item = data.arApItems.find((i) => i.id === itemId);
      if (!item) return;
      const amt = Number(document.getElementById('settleAmount').value);
      const remain = Math.max(0, Number(item.amount) - (Number(item.settledAmount) || 0));
      if (!amt || amt <= 0 || amt > remain + 0.001) {
        showToast('核销金额不能超过剩余未结金额');
        return;
      }

      item.settledAmount = Number(((Number(item.settledAmount) || 0) + amt).toFixed(2));
      if (item.settledAmount >= Number(item.amount) - 0.001) {
        item.settledAmount = Number(item.amount);
        item.status = 'settled';
      }

      data.transactions.push({
        id: uid('tx'),
        type: item.type === 'ar' ? 'income' : 'expense',
        amount: amt,
        date: document.getElementById('settleDate').value || todayStr(),
        category: item.category || (item.type === 'ar' ? '货款回笼' : '糯米/原料采购'),
        accountId: document.getElementById('settleAccount').value,
        contact: item.contact || '',
        invoiceType: item.invoiceType || 'none',
        invoiceNo: item.invoiceNo || '',
        note: `[${item.type === 'ar' ? '应收核销' : '应付核销'}] ${document.getElementById('settleNote').value.trim() || item.note || ''}`.trim(),
        createdAt: new Date().toTimeString().slice(0, 8)
      });

      saveData();
      closeSheet('settleModal');
      renderAll();
      showToast('核销成功，已自动记入流水');
    });

    // 全局动态事件委托
    document.addEventListener('click', (e) => {
      const tabJump = e.target.closest('[data-tab-jump]');
      if (tabJump) { switchTab(tabJump.dataset.tabJump); return; }

      const triggerProd = e.target.closest('[data-trigger-prod-modal]');
      if (triggerProd) { openQuickRecord('zongzi'); return; }

      const pickFlavor = e.target.closest('[data-pick-flavor]');
      if (pickFlavor) {
        const val = pickFlavor.dataset.pickFlavor;
        document.getElementById('prodFlavorValue').value = val;
        document.querySelectorAll('#prodFlavorPills [data-pick-flavor]').forEach((p) => {
          p.classList.toggle('selected', p.dataset.pickFlavor === val);
        });
        return;
      }

      const pickWorker = e.target.closest('[data-pick-worker]');
      if (pickWorker) {
        const val = pickWorker.dataset.pickWorker;
        document.getElementById('prodWorker').value = val;
        document.querySelectorAll('#prodWorkerPills [data-pick-worker]').forEach((p) => {
          p.classList.toggle('selected', p.dataset.pickWorker === val);
        });
        return;
      }

      const txEl = e.target.closest('[data-edit-tx]');
      if (txEl) { openEditTx(txEl.dataset.editTx); return; }

      const prodEl = e.target.closest('[data-edit-prod]');
      if (prodEl) { openEditProd(prodEl.dataset.editProd); return; }

      const arapEdit = e.target.closest('[data-edit-arap]');
      if (arapEdit) { openEditArAp(arapEdit.dataset.editArap); return; }

      const arapSettle = e.target.closest('[data-settle-arap]');
      if (arapSettle) { openSettleSheet(arapSettle.dataset.settleArap); return; }

      const accEdit = e.target.closest('[data-edit-account]');
      if (accEdit) { openAccountSheet(accEdit.dataset.editAccount); return; }

      const ctEdit = e.target.closest('[data-edit-contact]');
      if (ctEdit) { openContactSheet(ctEdit.dataset.editContact); return; }

      const delWorker = e.target.closest('[data-del-worker]');
      if (delWorker) {
        data.workers = data.workers.filter((w) => w !== delWorker.dataset.delWorker);
        saveData();
        renderSettingsView();
        showToast('已移除常用人员');
        return;
      }

      const delFlavor = e.target.closest('[data-del-flavor]');
      if (delFlavor) {
        if (data.flavors.length <= 1) { showToast('至少保留一种口味'); return; }
        data.flavors = data.flavors.filter((f) => f !== delFlavor.dataset.delFlavor);
        saveData();
        renderSettingsView();
        showToast('已删除口味');
        return;
      }

      const delCat = e.target.closest('[data-del-cat]');
      if (delCat) {
        const key = delCat.dataset.delCat;
        if (data.categories[key].length <= 1) { showToast('至少保留一个科目'); return; }
        data.categories[key] = data.categories[key].filter((c) => c !== delCat.dataset.catName);
        saveData();
        renderSettingsView();
        showToast('已删除科目');
      }
    });

    // 设置页操作
    document.getElementById('saveCompanyNameBtn').addEventListener('click', () => {
      const val = document.getElementById('companyNameInput').value.trim();
      if (!val) return;
      data.companyName = val;
      saveData();
      renderAll();
      showToast('名称已保存');
    });

    document.getElementById('addAccountBtn').addEventListener('click', () => openAccountSheet(null));
    document.getElementById('accountForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('accountId').value;
      const name = document.getElementById('accountName').value.trim();
      const type = document.getElementById('accountType').value;
      const initialBalance = Number(document.getElementById('accountInitial').value) || 0;
      if (!name) return;
      if (id) {
        const idx = data.accounts.findIndex((a) => a.id === id);
        if (idx >= 0) data.accounts[idx] = { id, name, type, initialBalance };
      } else {
        data.accounts.push({ id: uid('acc'), name, type, initialBalance });
      }
      saveData();
      closeSheet('accountModal');
      renderAll();
      showToast('账户已保存');
    });
    document.getElementById('deleteAccountBtn').addEventListener('click', () => {
      const id = document.getElementById('accountId').value;
      if (!id || data.accounts.length <= 1) return;
      if (!confirm('确定删除该账户吗？')) return;
      data.accounts = data.accounts.filter((a) => a.id !== id);
      saveData();
      closeSheet('accountModal');
      renderAll();
      showToast('已删除账户');
    });

    document.getElementById('contactForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('contactId').value;
      const rec = {
        id: id || uid('ct'),
        name: document.getElementById('contactName').value.trim(),
        role: document.getElementById('contactRole').value,
        phone: document.getElementById('contactPhone').value.trim(),
        note: document.getElementById('contactNote').value.trim()
      };
      if (!rec.name) return;
      if (id) {
        const idx = data.contacts.findIndex((c) => c.id === id);
        if (idx >= 0) data.contacts[idx] = rec;
      } else {
        data.contacts.push(rec);
      }
      saveData();
      closeSheet('contactModal');
      renderAll();
      showToast('往来单位已保存');
    });
    document.getElementById('deleteContactBtn').addEventListener('click', () => {
      const id = document.getElementById('contactId').value;
      if (!id || !confirm('确定删除该往来单位吗？')) return;
      data.contacts = data.contacts.filter((c) => c.id !== id);
      saveData();
      closeSheet('contactModal');
      renderAll();
      showToast('已删除');
    });

    document.getElementById('addWorkerSettingBtn').addEventListener('click', () => {
      const name = prompt('请输入包粽人员姓名（如：刘阿姨）');
      if (!name || !name.trim()) return;
      ensureWorkerExists(name.trim());
      saveData();
      renderSettingsView();
      showToast('已添加人员');
    });

    document.getElementById('addFlavorBtn').addEventListener('click', () => {
      const name = prompt('请输入新粽子口味（如：乌米肉粽）');
      if (!name || !name.trim()) return;
      if (!data.flavors.includes(name.trim())) data.flavors.push(name.trim());
      saveData();
      renderSettingsView();
      showToast('已添加口味');
    });

    document.getElementById('addCategoryBtn').addEventListener('click', () => {
      const kind = prompt('输入 1 新增「收入科目」，输入 2 新增「支出科目」', '2');
      if (kind !== '1' && kind !== '2') return;
      const name = prompt('请输入新科目名称');
      if (!name || !name.trim()) return;
      const key = kind === '1' ? 'income' : 'expense';
      if (!data.categories[key].includes(name.trim())) data.categories[key].push(name.trim());
      saveData();
      renderSettingsView();
      showToast('已添加科目');
    });

    document.getElementById('exportLedgerCsvBtn').addEventListener('click', exportLedgerCsv);
    document.getElementById('exportProductionCsvBtn').addEventListener('click', exportProductionCsv);
    document.getElementById('exportArApCsvBtn').addEventListener('click', exportArApCsv);
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      downloadBlob(JSON.stringify(data, null, 2), `${data.companyName}-数据备份-${todayStr()}.json`, 'application/json');
      showToast('已导出备份文件');
    });
    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const p = JSON.parse(reader.result);
          if (!p || !Array.isArray(p.accounts) || !Array.isArray(p.transactions)) throw new Error('bad');
          if (!confirm('导入备份将覆盖当前本机数据，确定继续吗？')) return;
          data = {
            companyName: p.companyName || '锦糯香',
            accounts: p.accounts,
            categories: p.categories || JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
            flavors: Array.isArray(p.flavors) && p.flavors.length ? p.flavors : [...DEFAULT_FLAVORS],
            workers: Array.isArray(p.workers) && p.workers.length ? p.workers : [...DEFAULT_WORKERS],
            contacts: p.contacts || [],
            transactions: p.transactions || [],
            arApItems: p.arApItems || [],
            productionLogs: Array.isArray(p.productionLogs) ? p.productionLogs : []
          };
          saveData();
          renderAll();
          showToast('数据恢复成功');
        } catch (_) {
          showToast('备份文件格式无效');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('loadDemoDataBtn').addEventListener('click', () => {
      if (!confirm('载入示例数据将覆盖当前数据，确定继续吗？')) return;
      loadDemoData();
    });

    document.getElementById('clearAllDataBtn').addEventListener('click', () => {
      if (!confirm('确定清空全部账目与包粽子数据吗？此操作不可撤销！')) return;
      data = defaultState();
      saveData();
      renderAll();
      showToast('已清空全部数据');
    });
  }

  // 注册并主动检查更新 Service Worker
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js?v=3.0').then((reg) => {
        reg.update().catch(() => {});
      }).catch(() => {});
    });
  }

  bindEvents();
  renderAll();
})();
