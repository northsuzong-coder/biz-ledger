(() => {
  'use strict';

  const STORAGE_KEY = 'biz_ledger_data_v1';

  const DEFAULT_CATEGORIES = {
    income: ['主营业务收入', '粽子零售', '团购礼盒', '货款回笼', '其他收入'],
    expense: ['糯米/原料采购', '粽叶/包装采购', '员工工资', '房租物业', '水电燃气', '物流快递', '推广营销', '税费社保', '设备维修', '其他支出']
  };

  const DEFAULT_FLAVORS = [
    '鲜肉粽', '蛋黄鲜肉粽', '蜜枣粽', '红豆沙粽', '板栗鲜肉粽', '碱水粽', '八宝粽', '梅干菜肉粽'
  ];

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
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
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
      const parsed = JSON.parse(raw);
      return {
        companyName: parsed.companyName && parsed.companyName !== '我的企业账本' ? parsed.companyName : '锦糯香',
        accounts: Array.isArray(parsed.accounts) && parsed.accounts.length ? parsed.accounts : JSON.parse(JSON.stringify(DEFAULT_ACCOUNTS)),
        categories: parsed.categories && parsed.categories.income && parsed.categories.expense ? parsed.categories : JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
        flavors: Array.isArray(parsed.flavors) && parsed.flavors.length ? parsed.flavors : [...DEFAULT_FLAVORS],
        contacts: Array.isArray(parsed.contacts) ? parsed.contacts : [],
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        arApItems: Array.isArray(parsed.arApItems) ? parsed.arApItems : [],
        productionLogs: Array.isArray(parsed.productionLogs) ? parsed.productionLogs : []
      };
    } catch (e) {
      return defaultState();
    }
  }

  let data = loadData();
  let ui = {
    activeTab: 'dashboard',
    selectedMonth: currentMonthStr(),
    hideAmounts: false,
    prodTab: 'daily',
    contactTab: 'ar',
    reportMode: 'month',
    entryType: 'expense',
    editingSource: null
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
      return `¥0.00`;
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

  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.add('hidden'), 2200);
  }

  function getAccountName(id) {
    const acc = data.accounts.find((a) => a.id === id);
    return acc ? acc.name : '已删除账户';
  }

  function computeAccountBalances() {
    const map = {};
    data.accounts.forEach((a) => {
      map[a.id] = Number(a.initialBalance) || 0;
    });
    data.transactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'income') {
        if (map[tx.accountId] !== undefined) map[tx.accountId] += amt;
      } else if (tx.type === 'expense') {
        if (map[tx.accountId] !== undefined) map[tx.accountId] -= amt;
      } else if (tx.type === 'transfer') {
        if (map[tx.accountId] !== undefined) map[tx.accountId] -= amt;
        if (map[tx.toAccountId] !== undefined) map[tx.toAccountId] += amt;
      }
    });
    return map;
  }

  function ensureContactExists(name, roleHint) {
    const trimmed = (name || '').trim();
    if (!trimmed) return;
    const existing = data.contacts.find((c) => c.name === trimmed);
    if (!existing) {
      data.contacts.push({
        id: uid('ct'),
        name: trimmed,
        role: roleHint || 'customer',
        phone: '',
        note: ''
      });
    }
  }

  function getAllWorkers() {
    const set = new Set();
    data.productionLogs.forEach((p) => { if (p.worker) set.add(p.worker); });
    return [...set];
  }

  function shiftMonth(ym, delta) {
    const [y, m] = ym.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  // ==================== 渲染逻辑 ====================

  function renderAll() {
    document.getElementById('companyNameTitle').textContent = data.companyName;
    document.getElementById('companyNameInput').value = data.companyName;
    document.getElementById('globalMonthInput').value = ui.selectedMonth;
    updateFilterOptions();
    renderDashboard();
    renderLedger();
    renderProduction();
    renderContacts();
    renderReports();
    renderSettings();
  }

  function updateFilterOptions() {
    const accFilter = document.getElementById('ledgerAccountFilter');
    const prevAcc = accFilter.value || 'all';
    accFilter.innerHTML = '<option value="all">全部账户</option>' +
      data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    if ([...accFilter.options].some((o) => o.value === prevAcc)) accFilter.value = prevAcc;

    const dl = document.getElementById('contactsDatalist');
    const names = new Set(data.contacts.map((c) => c.name));
    data.transactions.forEach((t) => { if (t.contact) names.add(t.contact); });
    data.arApItems.forEach((i) => { if (i.contact) names.add(i.contact); });
    dl.innerHTML = [...names].map((n) => `<option value="${escapeHtml(n)}"></option>`).join('');

    // 包粽子筛选器与快捷人员
    const workers = getAllWorkers();
    const wFilter = document.getElementById('prodWorkerFilter');
    const prevW = wFilter.value || 'all';
    wFilter.innerHTML = '<option value="all">全部人员</option>' +
      workers.map((w) => `<option value="${escapeHtml(w)}">${escapeHtml(w)}</option>`).join('');
    if ([...wFilter.options].some((o) => o.value === prevW)) wFilter.value = prevW;

    const fFilter = document.getElementById('prodFlavorFilter');
    const prevF = fFilter.value || 'all';
    const allFlavors = new Set(data.flavors);
    data.productionLogs.forEach((p) => { if (p.flavor) allFlavors.add(p.flavor); });
    fFilter.innerHTML = '<option value="all">全部口味</option>' +
      [...allFlavors].map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
    if ([...fFilter.options].some((o) => o.value === prevF)) fFilter.value = prevF;

    document.getElementById('workersDatalist').innerHTML =
      workers.map((w) => `<option value="${escapeHtml(w)}"></option>`).join('');
  }

  function renderDashboard() {
    const balances = computeAccountBalances();
    const totalBal = Object.values(balances).reduce((s, v) => s + v, 0);

    const monthTxs = data.transactions.filter((t) => (t.date || '').startsWith(ui.selectedMonth));
    const mIncome = monthTxs.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const mExpense = monthTxs.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
    const mNet = mIncome - mExpense;

    document.getElementById('dashboardMonthBadge').textContent = fmtMonthCN(ui.selectedMonth);
    document.getElementById('totalBalanceVal').textContent = fmtMoney(totalBal);
    document.getElementById('monthIncomeVal').textContent = fmtMoney(mIncome);
    document.getElementById('monthExpenseVal').textContent = fmtMoney(mExpense);
    document.getElementById('monthNetVal').textContent = fmtMoney(mNet, true);

    // 包粽子快捷概览
    const today = todayStr();
    const todayQty = data.productionLogs.filter((p) => p.date === today).reduce((s, p) => s + Number(p.quantity), 0);
    const monthQty = data.productionLogs.filter((p) => (p.date || '').startsWith(ui.selectedMonth)).reduce((s, p) => s + Number(p.quantity), 0);
    document.getElementById('dashZongziSub').textContent = `今日 ${fmtNum(todayQty)} 个 · 本月累计 ${fmtNum(monthQty)} 个`;

    const pendingAr = data.arApItems.filter((i) => i.type === 'ar' && i.status !== 'settled');
    const pendingAp = data.arApItems.filter((i) => i.type === 'ap' && i.status !== 'settled');
    const arSum = pendingAr.reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
    const apSum = pendingAp.reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);

    document.getElementById('dashPendingAr').textContent = fmtMoney(arSum);
    document.getElementById('dashPendingArCount').textContent = `${pendingAr.length} 笔待核销`;
    document.getElementById('dashPendingAp').textContent = fmtMoney(apSum);
    document.getElementById('dashPendingApCount').textContent = `${pendingAp.length} 笔待核销`;

    const accList = document.getElementById('dashboardAccountsList');
    accList.innerHTML = data.accounts.map((a) => `
      <div class="account-chip" data-edit-account="${a.id}">
        <div class="account-chip-type">${ACCOUNT_TYPE_LABELS[a.type] || '账户'}</div>
        <div class="account-chip-name">${escapeHtml(a.name)}</div>
        <div class="account-chip-bal">${fmtMoney(balances[a.id] || 0)}</div>
      </div>
    `).join('');

    const recent = [...data.transactions]
      .sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')))
      .slice(0, 6);

    const recentEl = document.getElementById('dashboardRecentList');
    if (!recent.length) {
      recentEl.innerHTML = `
        <div class="empty-state">
          <strong>还没有记账记录</strong>
          点击底部中间「+」开始记第一笔账，或点右上角齿轮载入示例数据。
        </div>`;
    } else {
      recentEl.innerHTML = recent.map(renderTxRowHtml).join('');
    }
  }

  function renderTxRowHtml(tx) {
    const isInc = tx.type === 'income';
    const isExp = tx.type === 'expense';
    const isTr = tx.type === 'transfer';
    const badgeCls = isInc ? 'badge-income' : isExp ? 'badge-expense' : 'badge-transfer';
    const badgeText = isInc ? '收' : isExp ? '支' : '转';
    const amtCls = isInc ? 'amount-income' : isExp ? 'amount-expense' : 'amount-transfer';
    const amtStr = isInc ? `+${fmtMoney(tx.amount)}` : isExp ? `-${fmtMoney(tx.amount)}` : fmtMoney(tx.amount);

    const title = isTr
      ? `${getAccountName(tx.accountId)} → ${getAccountName(tx.toAccountId)}`
      : (tx.category || (isInc ? '其他收入' : '其他支出'));

    const subParts = [];
    if (!isTr) subParts.push(getAccountName(tx.accountId));
    if (tx.contact) subParts.push(tx.contact);
    if (tx.invoiceNo) subParts.push(`凭证:${tx.invoiceNo}`);
    if (tx.note) subParts.push(tx.note);

    let invTag = '';
    if (!isTr && tx.invoiceType && tx.invoiceType !== 'none') {
      invTag = `<span class="mini-tag ${tx.invoiceType}">${INVOICE_LABELS[tx.invoiceType]}</span>`;
    }

    return `
      <div class="tx-item" data-edit-tx="${tx.id}">
        <div class="tx-left">
          <div class="tx-badge ${badgeCls}">${badgeText}</div>
          <div class="tx-info">
            <div class="tx-title-row">
              <span class="tx-title">${escapeHtml(title)}</span>
              ${invTag}
            </div>
            <div class="tx-sub">${escapeHtml(subParts.join(' · ') || '无备注')}</div>
          </div>
        </div>
        <div class="tx-right">
          <div class="tx-amount ${amtCls}">${amtStr}</div>
          <div class="tx-date-small">${tx.date.slice(5)}</div>
        </div>
      </div>
    `;
  }

  function renderLedger() {
    const keyword = (document.getElementById('ledgerSearch').value || '').trim().toLowerCase();
    const typeF = document.getElementById('ledgerTypeFilter').value;
    const accF = document.getElementById('ledgerAccountFilter').value;
    const invF = document.getElementById('ledgerInvoiceFilter').value;

    const list = data.transactions.filter((t) => {
      if (!(t.date || '').startsWith(ui.selectedMonth)) return false;
      if (typeF !== 'all' && t.type !== typeF) return false;
      if (accF !== 'all' && t.accountId !== accF && t.toAccountId !== accF) return false;
      if (invF !== 'all') {
        if (t.type === 'transfer') return false;
        if ((t.invoiceType || 'none') !== invF) return false;
      }
      if (keyword) {
        const hay = `${t.category || ''} ${t.contact || ''} ${t.note || ''} ${t.invoiceNo || ''} ${getAccountName(t.accountId)}`.toLowerCase();
        if (!hay.includes(keyword)) return false;
      }
      return true;
    }).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));

    const inc = list.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
    const exp = list.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);

    document.getElementById('ledgerSummaryBar').innerHTML = `
      <span>${fmtMonthCN(ui.selectedMonth)} · 共 ${list.length} 笔</span>
      <span>收 ${fmtMoney(inc)} / 支 ${fmtMoney(exp)}</span>
    `;

    const container = document.getElementById('ledgerList');
    if (!list.length) {
      container.innerHTML = `<div class="card-list"><div class="empty-state"><strong>本月暂无符合条件的流水</strong>切换月份或调整筛选条件查看</div></div>`;
      return;
    }

    const groups = {};
    list.forEach((t) => {
      if (!groups[t.date]) groups[t.date] = [];
      groups[t.date].push(t);
    });

    container.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((date) => {
      const items = groups[date];
      const dayInc = items.filter((t) => t.type === 'income').reduce((s, t) => s + Number(t.amount), 0);
      const dayExp = items.filter((t) => t.type === 'expense').reduce((s, t) => s + Number(t.amount), 0);
      return `
        <div class="ledger-day-group">
          <div class="ledger-day-header">
            <span>${date}</span>
            <span>收 ${fmtMoney(dayInc)} · 支 ${fmtMoney(dayExp)}</span>
          </div>
          <div class="card-list">
            ${items.map(renderTxRowHtml).join('')}
          </div>
        </div>
      `;
    }).join('');
  }

  // ==================== 包粽子产量模块 ====================

  function renderProduction() {
    document.querySelectorAll('[data-prod-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.prodTab === ui.prodTab);
    });

    const monthLogs = data.productionLogs.filter((p) => (p.date || '').startsWith(ui.selectedMonth));
    const today = todayStr();
    const todayQty = data.productionLogs.filter((p) => p.date === today).reduce((s, p) => s + Number(p.quantity), 0);
    const monthQty = monthLogs.reduce((s, p) => s + Number(p.quantity), 0);
    const workersSet = new Set(monthLogs.map((p) => p.worker).filter(Boolean));
    const flavorsSet = new Set(monthLogs.map((p) => p.flavor).filter(Boolean));

    document.getElementById('prodMonthTotal').textContent = `${fmtNum(monthQty)} 个`;
    document.getElementById('prodTodayTotal').textContent = `${fmtNum(todayQty)} 个`;
    document.getElementById('prodWorkerCount').textContent = `${workersSet.size} 人`;
    document.getElementById('prodFlavorCount').textContent = `${flavorsSet.size} 种`;

    const filterRow = document.getElementById('prodFilterRow');
    filterRow.classList.toggle('hidden', ui.prodTab !== 'daily');

    const container = document.getElementById('productionContent');

    if (ui.prodTab === 'daily') {
      const wF = document.getElementById('prodWorkerFilter').value;
      const fF = document.getElementById('prodFlavorFilter').value;
      const filtered = monthLogs.filter((p) => {
        if (wF !== 'all' && p.worker !== wF) return false;
        if (fF !== 'all' && p.flavor !== fF) return false;
        return true;
      }).sort((a, b) => (b.date + (b.createdAt || '')).localeCompare(a.date + (a.createdAt || '')));

      if (!filtered.length) {
        container.innerHTML = `<div class="card-list"><div class="empty-state"><strong>本月暂无包粽子记录</strong>点击上方「+ 记包粽子」登记每天的数量、口味和包粽人。</div></div>`;
        return;
      }

      const groups = {};
      filtered.forEach((p) => {
        if (!groups[p.date]) groups[p.date] = [];
        groups[p.date].push(p);
      });

      container.innerHTML = Object.keys(groups).sort((a, b) => b.localeCompare(a)).map((date) => {
        const items = groups[date];
        const dayTotal = items.reduce((s, p) => s + Number(p.quantity), 0);
        return `
          <div class="ledger-day-group">
            <div class="ledger-day-header">
              <span>${date}</span>
              <span>当日合计 ${fmtNum(dayTotal)} 个</span>
            </div>
            <div class="card-list">
              ${items.map((p) => `
                <div class="tx-item" data-edit-prod="${p.id}">
                  <div class="tx-left">
                    <div class="tx-badge badge-income">粽</div>
                    <div class="tx-info">
                      <div class="tx-title-row">
                        <span class="tx-title">${escapeHtml(p.flavor)}</span>
                        <span class="mini-tag special">${escapeHtml(p.worker)}</span>
                      </div>
                      <div class="tx-sub">${escapeHtml(p.note || '点击可编辑或删除')}</div>
                    </div>
                  </div>
                  <div class="tx-right">
                    <div class="tx-amount amount-income">${fmtNum(p.quantity)} 个</div>
                    <div class="tx-date-small">${p.date.slice(5)}</div>
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        `;
      }).join('');
    } else if (ui.prodTab === 'byWorker') {
      if (!monthLogs.length) {
        container.innerHTML = `<div class="card-list"><div class="empty-state"><strong>本月暂无人员产量统计</strong></div></div>`;
        return;
      }
      const workerMap = {};
      monthLogs.forEach((p) => {
        const w = p.worker || '未填姓名';
        if (!workerMap[w]) workerMap[w] = { total: 0, flavors: {} };
        workerMap[w].total += Number(p.quantity);
        workerMap[w].flavors[p.flavor] = (workerMap[w].flavors[p.flavor] || 0) + Number(p.quantity);
      });
      const rows = Object.entries(workerMap).sort((a, b) => b[1].total - a[1].total);
      container.innerHTML = rows.map(([worker, info]) => {
        const pct = monthQty > 0 ? ((info.total / monthQty) * 100).toFixed(1) : '0.0';
        const flavorDetail = Object.entries(info.flavors)
          .sort((a, b) => b[1] - a[1])
          .map(([f, q]) => `${f} ${fmtNum(q)}个`)
          .join(' · ');
        return `
          <div class="arap-card">
            <div class="arap-top">
              <div>
                <div class="arap-title">${escapeHtml(worker)} <span class="mini-tag">占 ${pct}%</span></div>
                <div class="arap-meta">${escapeHtml(flavorDetail)}</div>
              </div>
              <div class="tx-amount amount-income">${fmtNum(info.total)} 个</div>
            </div>
            <div class="arap-progress"><div class="arap-progress-fill" style="width:${pct}%;background:var(--income);"></div></div>
          </div>
        `;
      }).join('');
    } else {
      if (!monthLogs.length) {
        container.innerHTML = `<div class="card-list"><div class="empty-state"><strong>本月暂无口味产量统计</strong></div></div>`;
        return;
      }
      const flavorMap = {};
      monthLogs.forEach((p) => {
        const f = p.flavor || '其他口味';
        if (!flavorMap[f]) flavorMap[f] = { total: 0, workers: {} };
        flavorMap[f].total += Number(p.quantity);
        flavorMap[f].workers[p.worker] = (flavorMap[f].workers[p.worker] || 0) + Number(p.quantity);
      });
      const rows = Object.entries(flavorMap).sort((a, b) => b[1].total - a[1].total);
      container.innerHTML = rows.map(([flavor, info]) => {
        const pct = monthQty > 0 ? ((info.total / monthQty) * 100).toFixed(1) : '0.0';
        const workerDetail = Object.entries(info.workers)
          .sort((a, b) => b[1] - a[1])
          .map(([w, q]) => `${w} ${fmtNum(q)}个`)
          .join(' · ');
        return `
          <div class="arap-card">
            <div class="arap-top">
              <div>
                <div class="arap-title">${escapeHtml(flavor)} <span class="mini-tag">占 ${pct}%</span></div>
                <div class="arap-meta">${escapeHtml(workerDetail)}</div>
              </div>
              <div class="tx-amount" style="color:var(--accent)">${fmtNum(info.total)} 个</div>
            </div>
            <div class="arap-progress"><div class="arap-progress-fill" style="width:${pct}%;"></div></div>
          </div>
        `;
      }).join('');
    }
  }

  function renderContacts() {
    document.querySelectorAll('[data-contact-tab]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.contactTab === ui.contactTab);
    });

    const summaryEl = document.getElementById('contactsSummaryBar');
    const contentEl = document.getElementById('contactsContent');

    if (ui.contactTab === 'ar' || ui.contactTab === 'ap' || ui.contactTab === 'settled') {
      const items = data.arApItems.filter((i) => {
        if (ui.contactTab === 'settled') return i.status === 'settled';
        return i.type === ui.contactTab && i.status !== 'settled';
      }).sort((a, b) => (b.date || '').localeCompare(a.date || ''));

      const remainTotal = items.reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
      const totalAmount = items.reduce((s, i) => s + Number(i.amount), 0);

      if (ui.contactTab === 'ar') {
        summaryEl.innerHTML = `<span>待收款共 ${items.length} 笔</span><span>未收余额 ${fmtMoney(remainTotal)}</span>`;
      } else if (ui.contactTab === 'ap') {
        summaryEl.innerHTML = `<span>待付款共 ${items.length} 笔</span><span>未付余额 ${fmtMoney(remainTotal)}</span>`;
      } else {
        summaryEl.innerHTML = `<span>已核销共 ${items.length} 笔</span><span>累计核销 ${fmtMoney(totalAmount)}</span>`;
      }

      if (!items.length) {
        contentEl.innerHTML = `
          <div class="card-list"><div class="empty-state">
            <strong>暂无记录</strong>
            点击底部「+」选择「应收」或「应付」即可登记赊账或欠款。
          </div></div>`;
        return;
      }

      contentEl.innerHTML = items.map((item) => {
        const amt = Number(item.amount) || 0;
        const settled = Number(item.settledAmount) || 0;
        const remain = Math.max(0, amt - settled);
        const pct = amt > 0 ? Math.min(100, Math.round((settled / amt) * 100)) : 100;
        const isAr = item.type === 'ar';
        const isOverdue = item.status !== 'settled' && item.dueDate && item.dueDate < todayStr();

        return `
          <div class="arap-card">
            <div class="arap-top">
              <div>
                <div class="arap-title">
                  <span class="mini-tag" style="background:${isAr ? 'var(--ar-bg)' : 'var(--ap-bg)'};color:${isAr ? 'var(--ar)' : 'var(--ap)'};margin-right:4px;">${isAr ? '应收' : '应付'}</span>
                  ${escapeHtml(item.contact || '未填往来单位')}
                </div>
                <div class="arap-meta">
                  ${escapeHtml(item.category || '')} · 登记 ${item.date}
                  ${item.dueDate ? ` · 预计结清 ${item.dueDate}` : ''}
                  ${isOverdue ? ' <strong style="color:var(--expense)">(已逾期)</strong>' : ''}
                </div>
                ${item.note || item.invoiceNo ? `<div class="arap-meta">${escapeHtml([item.invoiceType !== 'none' ? INVOICE_LABELS[item.invoiceType] : '', item.invoiceNo ? `凭证:${item.invoiceNo}` : '', item.note].filter(Boolean).join(' · '))}</div>` : ''}
              </div>
              <div style="text-align:right">
                <div class="tx-amount ${isAr ? 'amount-ar' : 'amount-ap'}">${fmtMoney(item.status === 'settled' ? amt : remain)}</div>
                <div class="tx-date-small">总额 ${fmtMoney(amt)}</div>
              </div>
            </div>
            <div class="arap-progress"><div class="arap-progress-fill" style="width:${pct}%"></div></div>
            <div class="arap-footer">
              <span class="tx-date-small">已核销 ${fmtMoney(settled)} (${pct}%)</span>
              <div style="display:flex;gap:8px;">
                <button class="btn btn-outline btn-sm" data-edit-arap="${item.id}">编辑</button>
                ${item.status !== 'settled' ? `<button class="btn btn-primary btn-sm" data-settle-arap="${item.id}">${isAr ? '核销收款' : '核销付款'}</button>` : ''}
              </div>
            </div>
          </div>
        `;
      }).join('');
    } else {
      summaryEl.innerHTML = `
        <span>共 ${data.contacts.length} 家客户/供应商</span>
        <button class="btn btn-primary btn-sm" id="addContactInlineBtn">+ 新增单位</button>
      `;

      if (!data.contacts.length) {
        contentEl.innerHTML = `<div class="card-list"><div class="empty-state"><strong>暂无往来单位</strong>点击右上角新增客户或供应商，或在记账时填写单位名称自动建档。</div></div>`;
      } else {
        contentEl.innerHTML = data.contacts.map((c) => {
          const inc = data.transactions.filter((t) => t.type === 'income' && t.contact === c.name).reduce((s, t) => s + Number(t.amount), 0);
          const exp = data.transactions.filter((t) => t.type === 'expense' && t.contact === c.name).reduce((s, t) => s + Number(t.amount), 0);
          const ar = data.arApItems.filter((i) => i.type === 'ar' && i.status !== 'settled' && i.contact === c.name).reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
          const ap = data.arApItems.filter((i) => i.type === 'ap' && i.status !== 'settled' && i.contact === c.name).reduce((s, i) => s + Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0)), 0);
          return `
            <div class="arap-card">
              <div class="arap-top">
                <div>
                  <div class="arap-title">${escapeHtml(c.name)} <span class="mini-tag">${CONTACT_ROLE_LABELS[c.role] || '往来'}</span></div>
                  <div class="arap-meta">${escapeHtml([c.phone, c.note].filter(Boolean).join(' · ') || '无附加信息')}</div>
                </div>
                <button class="btn btn-outline btn-sm" data-edit-contact="${c.id}">编辑</button>
              </div>
              <div class="arap-meta" style="display:flex;justify-content:space-between;flex-wrap:wrap;gap:6px;margin-top:6px;">
                <span>累计收款: <strong style="color:var(--income)">${fmtMoney(inc)}</strong></span>
                <span>累计付款: <strong style="color:var(--expense)">${fmtMoney(exp)}</strong></span>
                ${ar > 0 ? `<span>待收: <strong style="color:var(--ar)">${fmtMoney(ar)}</strong></span>` : ''}
                ${ap > 0 ? `<span>待付: <strong style="color:var(--ap)">${fmtMoney(ap)}</strong></span>` : ''}
              </div>
            </div>
          `;
        }).join('');
      }
    }
  }

  function renderReports() {
    document.querySelectorAll('[data-report-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.reportMode === ui.reportMode);
    });

    const isYear = ui.reportMode === 'year';
    const prefix = isYear ? ui.selectedMonth.slice(0, 4) : ui.selectedMonth;
    const periodLabel = isYear ? `${prefix}年` : fmtMonthCN(ui.selectedMonth);

    const periodTxs = data.transactions.filter((t) => (t.date || '').startsWith(prefix) && t.type !== 'transfer');
    const incTxs = periodTxs.filter((t) => t.type === 'income');
    const expTxs = periodTxs.filter((t) => t.type === 'expense');

    const totalInc = incTxs.reduce((s, t) => s + Number(t.amount), 0);
    const totalExp = expTxs.reduce((s, t) => s + Number(t.amount), 0);
    const net = totalInc - totalExp;
    const margin = totalInc > 0 ? ((net / totalInc) * 100).toFixed(1) + '%' : '--';

    document.getElementById('reportOverviewCard').innerHTML = `
      <div class="report-card-title">${periodLabel}经营利润概览（结余率 ${margin}）</div>
      <div class="report-kpi-grid">
        <div class="kpi-box">
          <div class="kpi-label">总收入</div>
          <div class="kpi-val amount-income">${fmtMoney(totalInc)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">总支出</div>
          <div class="kpi-val amount-expense">${fmtMoney(totalExp)}</div>
        </div>
        <div class="kpi-box">
          <div class="kpi-label">净结余</div>
          <div class="kpi-val" style="color:${net >= 0 ? 'var(--text)' : 'var(--expense)'}">${fmtMoney(net, true)}</div>
        </div>
      </div>
    `;

    let months = [];
    if (isYear) {
      const y = ui.selectedMonth.slice(0, 4);
      document.getElementById('trendChartTitle').textContent = `${y}年各月收支对比`;
      for (let m = 1; m <= 12; m++) months.push(`${y}-${String(m).padStart(2, '0')}`);
    } else {
      document.getElementById('trendChartTitle').textContent = `近 6 个月收支趋势`;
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
    const chartW = Math.max(320, series.length * 46);
    const chartH = 150;
    const barMaxH = 100;

    const barsSvg = series.map((s, idx) => {
      const x = idx * 46 + 14;
      const incH = Math.round((s.inc / maxVal) * barMaxH);
      const expH = Math.round((s.exp / maxVal) * barMaxH);
      return `
        <g>
          <rect x="${x}" y="${116 - incH}" width="11" height="${incH}" rx="4" fill="#1d9a4c" />
          <rect x="${x + 13}" y="${116 - expH}" width="11" height="${expH}" rx="4" fill="#d70015" />
          <text x="${x + 12}" y="136" text-anchor="middle" font-size="10" fill="#86868b">${s.label}</text>
        </g>
      `;
    }).join('');

    document.getElementById('trendChartContainer').innerHTML = `
      <div style="display:flex;gap:14px;font-size:11px;color:var(--text-secondary);margin-bottom:6px;">
        <span><i style="display:inline-block;width:8px;height:8px;background:#1d9a4c;border-radius:2px;margin-right:4px;"></i>收入</span>
        <span><i style="display:inline-block;width:8px;height:8px;background:#d70015;border-radius:2px;margin-right:4px;"></i>支出</span>
      </div>
      <svg width="${chartW}" height="${chartH}" viewBox="0 0 ${chartW} ${chartH}">
        <line x1="6" y1="116" x2="${chartW - 6}" y2="116" stroke="rgba(0,0,0,0.08)" stroke-width="1" />
        ${barsSvg}
      </svg>
    `;

    renderBreakdown('expenseBreakdown', expTxs, totalExp, '#d70015');
    renderBreakdown('incomeBreakdown', incTxs, totalInc, '#1d9a4c');

    const invTypes = [
      { key: 'special', label: '增值税专票', color: '#0071e3' },
      { key: 'normal', label: '增值税普票', color: '#c96a00' },
      { key: 'none', label: '无票记录', color: '#86868b' }
    ];
    document.getElementById('invoiceSummaryBox').innerHTML = invTypes.map((it) => {
      const sum = periodTxs.filter((t) => (t.invoiceType || 'none') === it.key).reduce((s, t) => s + Number(t.amount), 0);
      const cnt = periodTxs.filter((t) => (t.invoiceType || 'none') === it.key).length;
      return `
        <div class="kpi-box">
          <div class="kpi-label">${it.label} (${cnt}笔)</div>
          <div class="kpi-val" style="color:${it.color};font-size:13px;">${fmtMoney(sum)}</div>
        </div>
      `;
    }).join('');
  }

  function renderBreakdown(elId, txs, total, color) {
    const el = document.getElementById(elId);
    if (!txs.length || total <= 0) {
      el.innerHTML = `<div class="empty-state" style="padding:14px;">暂无数据</div>`;
      return;
    }
    const map = {};
    txs.forEach((t) => {
      const k = t.category || '未分类';
      map[k] = (map[k] || 0) + Number(t.amount);
    });
    const rows = Object.entries(map).sort((a, b) => b[1] - a[1]);
    el.innerHTML = rows.map(([cat, amt]) => {
      const pct = ((amt / total) * 100).toFixed(1);
      return `
        <div class="breakdown-item">
          <div class="breakdown-row">
            <span>${escapeHtml(cat)} <small style="color:var(--text-secondary)">${pct}%</small></span>
            <strong>${fmtMoney(amt)}</strong>
          </div>
          <div class="breakdown-bar">
            <div class="breakdown-fill" style="width:${pct}%;background:${color};"></div>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderSettings() {
    const balances = computeAccountBalances();
    document.getElementById('settingsAccountsList').innerHTML = data.accounts.map((a) => `
      <div class="settings-row">
        <div>
          <strong>${escapeHtml(a.name)}</strong>
          <div class="tx-date-small">${ACCOUNT_TYPE_LABELS[a.type] || '账户'} · 当前余额 ${fmtMoney(balances[a.id] || 0)}</div>
        </div>
        <button class="btn btn-outline btn-sm" data-edit-account="${a.id}">修改余额</button>
      </div>
    `).join('');

    document.getElementById('settingsFlavorsList').innerHTML = data.flavors.map((f) => `
      <span class="cat-tag flavor">${escapeHtml(f)} <button data-del-flavor="${escapeHtml(f)}" title="删除">×</button></span>
    `).join('');

    const catEl = document.getElementById('settingsCategoriesList');
    const incTags = data.categories.income.map((c) => `
      <span class="cat-tag income">收·${escapeHtml(c)} <button data-del-cat="income" data-cat-name="${escapeHtml(c)}" title="删除">×</button></span>
    `);
    const expTags = data.categories.expense.map((c) => `
      <span class="cat-tag expense">支·${escapeHtml(c)} <button data-del-cat="expense" data-cat-name="${escapeHtml(c)}" title="删除">×</button></span>
    `);
    catEl.innerHTML = [...incTags, ...expTags].join('');
  }

  // ==================== 弹窗与表单 ====================

  function switchTab(tab) {
    ui.activeTab = tab;
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.getElementById(`view-${tab}`).classList.add('active');
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    window.scrollTo({ top: 0, behavior: 'instant' });
  }

  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function populateEntrySelects(type) {
    const catSel = document.getElementById('entryCategory');
    const catList = (type === 'income' || type === 'ar') ? data.categories.income : data.categories.expense;
    catSel.innerHTML = catList.map((c) => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('');

    const accOpts = data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    document.getElementById('entryAccount').innerHTML = accOpts;
    document.getElementById('entryToAccount').innerHTML = accOpts;
    if (data.accounts.length > 1) document.getElementById('entryToAccount').selectedIndex = 1;
  }

  function setEntryTypeUI(type) {
    ui.entryType = type;
    document.querySelectorAll('#entryTypeTabs .type-tab').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.type === type);
    });
    populateEntrySelects(type);

    const isTransfer = type === 'transfer';
    const isArAp = type === 'ar' || type === 'ap';

    document.getElementById('fieldCategory').classList.toggle('hidden', isTransfer);
    document.getElementById('fieldAccount').classList.toggle('hidden', isArAp);
    document.getElementById('fieldToAccount').classList.toggle('hidden', !isTransfer);
    document.getElementById('fieldContact').classList.toggle('hidden', isTransfer);
    document.getElementById('fieldDueDate').classList.toggle('hidden', !isArAp);
    document.getElementById('fieldInvoiceType').classList.toggle('hidden', isTransfer);
    document.getElementById('fieldInvoiceNo').classList.toggle('hidden', isTransfer);

    document.getElementById('entryAccountLabel').textContent = isTransfer ? '转出账户' : '资金账户';
  }

  function openNewEntryModal(defaultType = 'expense') {
    ui.editingSource = null;
    document.getElementById('entryModalTitle').textContent = '记一笔账';
    document.getElementById('entryId').value = '';
    document.getElementById('entryAmount').value = '';
    document.getElementById('entryDate').value = todayStr();
    document.getElementById('entryDueDate').value = '';
    document.getElementById('entryContact').value = '';
    document.getElementById('entryInvoiceType').value = 'none';
    document.getElementById('entryInvoiceNo').value = '';
    document.getElementById('entryNote').value = '';
    document.getElementById('deleteEntryBtn').classList.add('hidden');
    document.querySelectorAll('#entryTypeTabs .type-tab').forEach((b) => (b.disabled = false));
    setEntryTypeUI(defaultType);
    openModal('entryModal');
    setTimeout(() => document.getElementById('entryAmount').focus(), 120);
  }

  function openProductionModal(prodId = null) {
    const item = prodId ? data.productionLogs.find((p) => p.id === prodId) : null;
    document.getElementById('prodModalTitle').textContent = item ? '编辑包粽子记录' : '记录包粽子';
    document.getElementById('prodId').value = item ? item.id : '';
    document.getElementById('prodQuantity').value = item ? item.quantity : '';
    document.getElementById('prodDate').value = item ? item.date : todayStr();

    const flavorSel = document.getElementById('prodFlavor');
    const flavorList = [...data.flavors];
    if (item && item.flavor && !flavorList.includes(item.flavor)) flavorList.unshift(item.flavor);
    flavorSel.innerHTML = flavorList.map((f) => `<option value="${escapeHtml(f)}">${escapeHtml(f)}</option>`).join('');
    if (item && item.flavor) flavorSel.value = item.flavor;

    document.getElementById('prodWorker').value = item ? item.worker : '';
    document.getElementById('prodNote').value = item ? (item.note || '') : '';
    document.getElementById('deleteProdBtn').classList.toggle('hidden', !item);

    // 快捷人员标签
    const workers = getAllWorkers();
    const chipsEl = document.getElementById('quickWorkersChips');
    chipsEl.innerHTML = workers.slice(0, 8).map((w) =>
      `<button type="button" class="quick-chip" data-pick-worker="${escapeHtml(w)}">${escapeHtml(w)}</button>`
    ).join('');

    openModal('productionModal');
    if (!item) setTimeout(() => document.getElementById('prodQuantity').focus(), 120);
  }

  function openEditTxModal(txId) {
    const tx = data.transactions.find((t) => t.id === txId);
    if (!tx) return;
    ui.editingSource = 'tx';
    document.getElementById('entryModalTitle').textContent = '编辑流水记录';
    document.getElementById('entryId').value = tx.id;
    setEntryTypeUI(tx.type);
    document.querySelectorAll('#entryTypeTabs .type-tab').forEach((b) => {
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
    openModal('entryModal');
  }

  function openEditArApModal(itemId) {
    const item = data.arApItems.find((i) => i.id === itemId);
    if (!item) return;
    ui.editingSource = 'arap';
    document.getElementById('entryModalTitle').textContent = item.type === 'ar' ? '编辑应收账款' : '编辑应付账款';
    document.getElementById('entryId').value = item.id;
    setEntryTypeUI(item.type);
    document.querySelectorAll('#entryTypeTabs .type-tab').forEach((b) => {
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
    openModal('entryModal');
  }

  function openSettleModal(itemId) {
    const item = data.arApItems.find((i) => i.id === itemId);
    if (!item) return;
    const remain = Math.max(0, Number(item.amount) - (Number(item.settledAmount) || 0));
    const isAr = item.type === 'ar';
    document.getElementById('settleModalTitle').textContent = isAr ? '核销应收收款' : '核销应付付款';
    document.getElementById('settleItemId').value = item.id;
    document.getElementById('settleInfoBox').innerHTML = `
      <strong>${escapeHtml(item.contact || '往来单位')}</strong> · ${escapeHtml(item.category || '')}<br />
      总额 ${fmtMoney(item.amount)}，已核销 ${fmtMoney(item.settledAmount || 0)}，本次待核销 <strong>${fmtMoney(remain)}</strong>
    `;
    document.getElementById('settleAmount').value = remain.toFixed(2);
    document.getElementById('settleAmount').max = remain.toFixed(2);
    document.getElementById('settleDate').value = todayStr();
    document.getElementById('settleAccount').innerHTML = data.accounts.map((a) => `<option value="${a.id}">${escapeHtml(a.name)}</option>`).join('');
    document.getElementById('settleNote').value = '';
    openModal('settleModal');
  }

  function openAccountModal(accountId = null) {
    const acc = accountId ? data.accounts.find((a) => a.id === accountId) : null;
    document.getElementById('accountModalTitle').textContent = acc ? '编辑资金账户' : '新增资金账户';
    document.getElementById('accountId').value = acc ? acc.id : '';
    document.getElementById('accountName').value = acc ? acc.name : '';
    document.getElementById('accountType').value = acc ? acc.type : 'bank';
    document.getElementById('accountInitial').value = acc ? acc.initialBalance : 0;
    document.getElementById('deleteAccountBtn').classList.toggle('hidden', !acc || data.accounts.length <= 1);
    openModal('accountModal');
  }

  function openContactModal(contactId = null) {
    const ct = contactId ? data.contacts.find((c) => c.id === contactId) : null;
    document.getElementById('contactModalTitle').textContent = ct ? '编辑往来单位' : '新增往来单位';
    document.getElementById('contactId').value = ct ? ct.id : '';
    document.getElementById('contactName').value = ct ? ct.name : '';
    document.getElementById('contactRole').value = ct ? ct.role : 'customer';
    document.getElementById('contactPhone').value = ct ? ct.phone || '' : '';
    document.getElementById('contactNote').value = ct ? ct.note || '' : '';
    document.getElementById('deleteContactBtn').classList.toggle('hidden', !ct);
    openModal('contactModal');
  }

  // ==================== 导出与备份 ====================

  function downloadFile(content, filename, mime) {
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

  function csvCell(v) {
    const s = String(v === undefined || v === null ? '' : v);
    if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
    return s;
  }

  function exportLedgerCsv() {
    if (!data.transactions.length) {
      showToast('暂无流水可导出');
      return;
    }
    const header = ['日期', '类型', '分类', '金额', '资金账户', '转入账户', '往来单位', '发票类型', '发票/凭证号', '备注'];
    const typeMap = { income: '收入', expense: '支出', transfer: '内部转账' };
    const rows = [...data.transactions]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((t) => [
        t.date,
        typeMap[t.type] || t.type,
        t.category || '',
        Number(t.amount).toFixed(2),
        getAccountName(t.accountId),
        t.toAccountId ? getAccountName(t.toAccountId) : '',
        t.contact || '',
        t.type === 'transfer' ? '' : (INVOICE_LABELS[t.invoiceType] || '无票'),
        t.invoiceNo || '',
        t.note || ''
      ].map(csvCell).join(','));

    const csv = '\uFEFF' + [header.join(','), ...rows].join('\r\n');
    downloadFile(csv, `${data.companyName}-流水明细-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
    showToast('已导出流水 Excel');
  }

  function exportProductionCsv() {
    if (!data.productionLogs.length) {
      showToast('暂无包粽子记录可导出');
      return;
    }
    const header = ['日期', '包粽人', '口味', '数量(个)', '备注'];
    const rows = [...data.productionLogs]
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((p) => [p.date, p.worker, p.flavor, p.quantity, p.note || ''].map(csvCell).join(','));
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\r\n');
    downloadFile(csv, `${data.companyName}-包粽子产量-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
    showToast('已导出包粽子 Excel');
  }

  function exportArApCsv() {
    if (!data.arApItems.length) {
      showToast('暂无应收应付记录');
      return;
    }
    const header = ['登记日期', '类型', '往来单位', '分类', '总额', '已核销', '未核销余额', '预计结清日期', '状态', '发票类型', '凭证号', '备注'];
    const rows = data.arApItems.map((i) => {
      const remain = Math.max(0, Number(i.amount) - (Number(i.settledAmount) || 0));
      return [
        i.date,
        i.type === 'ar' ? '应收' : '应付',
        i.contact || '',
        i.category || '',
        Number(i.amount).toFixed(2),
        Number(i.settledAmount || 0).toFixed(2),
        remain.toFixed(2),
        i.dueDate || '',
        i.status === 'settled' ? '已核销' : '待核销',
        INVOICE_LABELS[i.invoiceType] || '无票',
        i.invoiceNo || '',
        i.note || ''
      ].map(csvCell).join(',');
    });
    const csv = '\uFEFF' + [header.join(','), ...rows].join('\r\n');
    downloadFile(csv, `${data.companyName}-应收应付-${todayStr()}.csv`, 'text/csv;charset=utf-8;');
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
      contacts: [
        { id: 'ct_1', name: '江南糯米原料厂', role: 'supplier', phone: '13800138001', note: '长期糯米供货' },
        { id: 'ct_2', name: '悦享商超连锁', role: 'customer', phone: '13900139002', note: '月结大客户' },
        { id: 'ct_3', name: '绿竹粽叶合作社', role: 'supplier', phone: '13700137003', note: '高山粽叶' }
      ],
      transactions: [
        { id: uid('tx'), type: 'income', amount: 28600, date: `${ym}-05`, category: '团购礼盒', accountId: 'acc_bank', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'FP-1205', note: '企业端午礼盒预付款', createdAt: '09:30' },
        { id: uid('tx'), type: 'expense', amount: 9200, date: `${ym}-06`, category: '糯米/原料采购', accountId: 'acc_bank', contact: '江南糯米原料厂', invoiceType: 'normal', invoiceNo: 'CG-1206', note: '精选圆糯米2吨', createdAt: '11:00' },
        { id: uid('tx'), type: 'expense', amount: 3400, date: `${ym}-09`, category: '粽叶/包装采购', accountId: 'acc_wechat', contact: '绿竹粽叶合作社', invoiceType: 'none', invoiceNo: '', note: '干粽叶+真空袋', createdAt: '14:20' },
        { id: uid('tx'), type: 'income', amount: 6850, date: today, category: '粽子零售', accountId: 'acc_wechat', contact: '', invoiceType: 'none', invoiceNo: '', note: '门店今日零售汇总', createdAt: '18:00' },
        { id: uid('tx'), type: 'income', amount: 24000, date: `${prevYm}-18`, category: '主营业务收入', accountId: 'acc_bank', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'FP-1118', note: '上月供货结算', createdAt: '10:00' },
        { id: uid('tx'), type: 'expense', amount: 12500, date: `${prevYm}-25`, category: '员工工资', accountId: 'acc_bank', contact: '', invoiceType: 'none', invoiceNo: '', note: '包粽师傅与店员工资', createdAt: '16:00' }
      ],
      arApItems: [
        { id: uid('ar'), type: 'ar', amount: 16800, settledAmount: 5000, status: 'pending', date: `${ym}-10`, dueDate: `${ym}-31`, category: '团购礼盒', contact: '悦享商超连锁', invoiceType: 'special', invoiceNo: 'HT-1210', note: '尾款验收后结清' },
        { id: uid('ap'), type: 'ap', amount: 4800, settledAmount: 0, status: 'pending', date: `${ym}-12`, dueDate: `${ym}-28`, category: '糯米/原料采购', contact: '江南糯米原料厂', invoiceType: 'normal', invoiceNo: 'CG-1212', note: '月底统一结账' }
      ],
      productionLogs: [
        { id: uid('pr'), date: today, worker: '张阿姨', flavor: '蛋黄鲜肉粽', quantity: 260, note: '180g礼盒装', createdAt: '11:30' },
        { id: uid('pr'), date: today, worker: '李阿姨', flavor: '鲜肉粽', quantity: 310, note: '门店热卖款', createdAt: '12:00' },
        { id: uid('pr'), date: today, worker: '王师傅', flavor: '蜜枣粽', quantity: 220, note: '甜口真空装', createdAt: '15:10' },
        { id: uid('pr'), date: `${ym}-12`, worker: '张阿姨', flavor: '板栗鲜肉粽', quantity: 240, note: '商超订单', createdAt: '16:00' },
        { id: uid('pr'), date: `${ym}-12`, worker: '李阿姨', flavor: '红豆沙粽', quantity: 190, note: '', createdAt: '16:30' }
      ]
    };
    ui.selectedMonth = ym;
    saveData();
    renderAll();
    showToast('已载入锦糯香示例数据');
  }

  // ==================== 事件绑定 ====================

  function bindEvents() {
    document.querySelectorAll('.nav-item').forEach((btn) => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    document.getElementById('openSettingsBtn').addEventListener('click', () => switchTab('settings'));

    document.querySelectorAll('[data-jump]').forEach((el) => {
      el.addEventListener('click', (e) => {
        if (e.target.closest('button')) return;
        if (el.dataset.subtab) ui.contactTab = el.dataset.subtab;
        switchTab(el.dataset.jump);
        renderContacts();
      });
    });

    document.getElementById('dashManageAccountsBtn').addEventListener('click', () => switchTab('settings'));
    document.getElementById('dashAddZongziBtn').addEventListener('click', (e) => {
      e.stopPropagation();
      openProductionModal(null);
    });
    document.getElementById('addProductionBtn').addEventListener('click', () => openProductionModal(null));

    document.getElementById('togglePrivacyBtn').addEventListener('click', () => {
      ui.hideAmounts = !ui.hideAmounts;
      renderAll();
    });

    document.getElementById('prevMonthBtn').addEventListener('click', () => {
      ui.selectedMonth = shiftMonth(ui.selectedMonth, -1);
      renderAll();
    });
    document.getElementById('nextMonthBtn').addEventListener('click', () => {
      ui.selectedMonth = shiftMonth(ui.selectedMonth, 1);
      renderAll();
    });
    document.getElementById('globalMonthInput').addEventListener('change', (e) => {
      if (e.target.value) {
        ui.selectedMonth = e.target.value;
        renderAll();
      }
    });

    ['ledgerSearch', 'ledgerTypeFilter', 'ledgerAccountFilter', 'ledgerInvoiceFilter'].forEach((id) => {
      document.getElementById(id).addEventListener('input', renderLedger);
      document.getElementById(id).addEventListener('change', renderLedger);
    });

    ['prodWorkerFilter', 'prodFlavorFilter'].forEach((id) => {
      document.getElementById(id).addEventListener('change', renderProduction);
    });

    document.querySelectorAll('[data-prod-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.prodTab = btn.dataset.prodTab;
        renderProduction();
      });
    });

    document.querySelectorAll('[data-contact-tab]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.contactTab = btn.dataset.contactTab;
        renderContacts();
      });
    });

    document.querySelectorAll('[data-report-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.reportMode = btn.dataset.reportMode;
        renderReports();
      });
    });

    document.getElementById('openAddModalBtn').addEventListener('click', () => {
      if (ui.activeTab === 'production') {
        openProductionModal(null);
      } else {
        openNewEntryModal('expense');
      }
    });

    document.querySelectorAll('#entryTypeTabs .type-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (!btn.disabled) setEntryTypeUI(btn.dataset.type);
      });
    });

    document.querySelectorAll('[data-close-modal]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll('.modal-backdrop').forEach((bg) => {
      bg.addEventListener('click', (e) => {
        if (e.target === bg) bg.classList.add('hidden');
      });
    });

    // 保存包粽子记录
    document.getElementById('productionForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('prodId').value;
      const quantity = parseInt(document.getElementById('prodQuantity').value, 10);
      const date = document.getElementById('prodDate').value;
      const flavor = document.getElementById('prodFlavor').value;
      const worker = document.getElementById('prodWorker').value.trim();
      const note = document.getElementById('prodNote').value.trim();

      if (!quantity || quantity <= 0 || !worker) {
        showToast('请填写正确的数量和包粽人');
        return;
      }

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
      closeModal('productionModal');
      renderAll();
      showToast(id ? '产量记录已更新' : `已记录 ${worker} 包了 ${quantity} 个${flavor}`);
    });

    document.getElementById('deleteProdBtn').addEventListener('click', () => {
      const id = document.getElementById('prodId').value;
      if (!id || !confirm('确定删除这条包粽子记录吗？')) return;
      data.productionLogs = data.productionLogs.filter((p) => p.id !== id);
      saveData();
      closeModal('productionModal');
      renderAll();
      showToast('已删除');
    });

    // 保存账目记录
    document.getElementById('entryForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('entryId').value;
      const type = ui.entryType;
      const amount = Number(document.getElementById('entryAmount').value);
      const date = document.getElementById('entryDate').value;
      if (!amount || amount <= 0) {
        showToast('请输入正确金额');
        return;
      }

      if (type === 'transfer') {
        const fromAcc = document.getElementById('entryAccount').value;
        const toAcc = document.getElementById('entryToAccount').value;
        if (fromAcc === toAcc) {
          showToast('转出与转入账户不能相同');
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
            data.arApItems[idx] = {
              ...old,
              ...record,
              status: settled >= amount ? 'settled' : 'pending'
            };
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
      closeModal('entryModal');
      renderAll();
      showToast(id ? '记录已更新' : '记账成功');
    });

    document.getElementById('deleteEntryBtn').addEventListener('click', () => {
      const id = document.getElementById('entryId').value;
      if (!id || !confirm('确定删除这条记录吗？')) return;
      if (ui.editingSource === 'arap') {
        data.arApItems = data.arApItems.filter((i) => i.id !== id);
      } else {
        data.transactions = data.transactions.filter((t) => t.id !== id);
      }
      saveData();
      closeModal('entryModal');
      renderAll();
      showToast('已删除');
    });

    document.getElementById('settleForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const itemId = document.getElementById('settleItemId').value;
      const item = data.arApItems.find((i) => i.id === itemId);
      if (!item) return;

      const amt = Number(document.getElementById('settleAmount').value);
      const remain = Math.max(0, Number(item.amount) - (Number(item.settledAmount) || 0));
      if (!amt || amt <= 0 || amt > remain + 0.001) {
        showToast('核销金额不能超过未核销余额');
        return;
      }

      const date = document.getElementById('settleDate').value;
      const accountId = document.getElementById('settleAccount').value;
      const note = document.getElementById('settleNote').value.trim();

      item.settledAmount = Number(((Number(item.settledAmount) || 0) + amt).toFixed(2));
      if (item.settledAmount >= Number(item.amount) - 0.001) {
        item.settledAmount = Number(item.amount);
        item.status = 'settled';
      }

      data.transactions.push({
        id: uid('tx'),
        type: item.type === 'ar' ? 'income' : 'expense',
        amount: amt,
        date,
        category: item.category || (item.type === 'ar' ? '货款回笼' : '糯米/原料采购'),
        accountId,
        contact: item.contact || '',
        invoiceType: item.invoiceType || 'none',
        invoiceNo: item.invoiceNo || '',
        note: `[${item.type === 'ar' ? '应收核销' : '应付核销'}] ${note || item.note || ''}`.trim(),
        createdAt: new Date().toTimeString().slice(0, 8)
      });

      saveData();
      closeModal('settleModal');
      renderAll();
      showToast('核销成功并已自动入账');
    });

    // 动态委托
    document.addEventListener('click', (e) => {
      const txEl = e.target.closest('[data-edit-tx]');
      if (txEl) { openEditTxModal(txEl.dataset.editTx); return; }

      const prodEl = e.target.closest('[data-edit-prod]');
      if (prodEl) { openProductionModal(prodEl.dataset.editProd); return; }

      const pickWorker = e.target.closest('[data-pick-worker]');
      if (pickWorker) {
        document.getElementById('prodWorker').value = pickWorker.dataset.pickWorker;
        return;
      }

      const arapEdit = e.target.closest('[data-edit-arap]');
      if (arapEdit) { openEditArApModal(arapEdit.dataset.editArap); return; }

      const arapSettle = e.target.closest('[data-settle-arap]');
      if (arapSettle) { openSettleModal(arapSettle.dataset.settleArap); return; }

      const accEdit = e.target.closest('[data-edit-account]');
      if (accEdit) { openAccountModal(accEdit.dataset.editAccount); return; }

      const ctEdit = e.target.closest('[data-edit-contact]');
      if (ctEdit) { openContactModal(ctEdit.dataset.editContact); return; }

      if (e.target.id === 'addContactInlineBtn') { openContactModal(null); return; }

      const delFlavor = e.target.closest('[data-del-flavor]');
      if (delFlavor) {
        if (data.flavors.length <= 1) { showToast('至少保留一种口味'); return; }
        data.flavors = data.flavors.filter((f) => f !== delFlavor.dataset.delFlavor);
        saveData();
        renderSettings();
        showToast('已删除口味');
        return;
      }

      const delCat = e.target.closest('[data-del-cat]');
      if (delCat) {
        const type = delCat.dataset.delCat;
        const name = delCat.dataset.catName;
        if (data.categories[type].length <= 1) { showToast('至少保留一个分类'); return; }
        data.categories[type] = data.categories[type].filter((c) => c !== name);
        saveData();
        renderSettings();
        showToast('已删除分类');
      }
    });

    // 设置页操作
    document.getElementById('saveCompanyNameBtn').addEventListener('click', () => {
      const val = document.getElementById('companyNameInput').value.trim();
      if (!val) return;
      data.companyName = val;
      saveData();
      renderAll();
      showToast('企业名称已保存');
    });

    document.getElementById('addAccountBtn').addEventListener('click', () => openAccountModal(null));

    document.getElementById('addFlavorBtn').addEventListener('click', () => {
      const name = prompt('请输入新粽子口味名称（如：黑米紫薯粽、五花肉粽）');
      if (!name || !name.trim()) return;
      if (!data.flavors.includes(name.trim())) {
        data.flavors.push(name.trim());
        saveData();
        renderSettings();
        showToast('已新增口味');
      }
    });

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
      closeModal('accountModal');
      renderAll();
      showToast('账户已保存');
    });

    document.getElementById('deleteAccountBtn').addEventListener('click', () => {
      const id = document.getElementById('accountId').value;
      if (!id || data.accounts.length <= 1) return;
      if (!confirm('确定删除该账户？历史流水会保留但不再关联此账户。')) return;
      data.accounts = data.accounts.filter((a) => a.id !== id);
      saveData();
      closeModal('accountModal');
      renderAll();
      showToast('账户已删除');
    });

    document.getElementById('contactForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const id = document.getElementById('contactId').value;
      const record = {
        id: id || uid('ct'),
        name: document.getElementById('contactName').value.trim(),
        role: document.getElementById('contactRole').value,
        phone: document.getElementById('contactPhone').value.trim(),
        note: document.getElementById('contactNote').value.trim()
      };
      if (!record.name) return;
      if (id) {
        const idx = data.contacts.findIndex((c) => c.id === id);
        if (idx >= 0) data.contacts[idx] = record;
      } else {
        data.contacts.push(record);
      }
      saveData();
      closeModal('contactModal');
      renderAll();
      showToast('往来单位已保存');
    });

    document.getElementById('deleteContactBtn').addEventListener('click', () => {
      const id = document.getElementById('contactId').value;
      if (!id || !confirm('确定删除该往来单位？')) return;
      data.contacts = data.contacts.filter((c) => c.id !== id);
      saveData();
      closeModal('contactModal');
      renderAll();
      showToast('已删除往来单位');
    });

    document.getElementById('addCategoryBtn').addEventListener('click', () => {
      const kind = prompt('输入分类类型：输入 1 代表收入分类，输入 2 代表支出分类', '2');
      if (kind !== '1' && kind !== '2') return;
      const name = prompt('请输入新分类名称（如：礼盒定制费、冷链运费）');
      if (!name || !name.trim()) return;
      const key = kind === '1' ? 'income' : 'expense';
      if (!data.categories[key].includes(name.trim())) {
        data.categories[key].push(name.trim());
        saveData();
        renderSettings();
        showToast('已新增分类');
      }
    });

    document.getElementById('exportLedgerCsvBtn').addEventListener('click', exportLedgerCsv);
    document.getElementById('exportProductionCsvBtn').addEventListener('click', exportProductionCsv);
    document.getElementById('exportArApCsvBtn').addEventListener('click', exportArApCsv);
    document.getElementById('exportJsonBtn').addEventListener('click', () => {
      downloadFile(JSON.stringify(data, null, 2), `${data.companyName}-完整备份-${todayStr()}.json`, 'application/json');
      showToast('已导出 JSON 备份文件');
    });
    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed || !Array.isArray(parsed.accounts) || !Array.isArray(parsed.transactions)) {
            throw new Error('格式不正确');
          }
          if (!confirm('导入备份将覆盖当前手机上的账目数据，确定继续？')) return;
          data = {
            companyName: parsed.companyName || '锦糯香',
            accounts: parsed.accounts,
            categories: parsed.categories || JSON.parse(JSON.stringify(DEFAULT_CATEGORIES)),
            flavors: Array.isArray(parsed.flavors) && parsed.flavors.length ? parsed.flavors : [...DEFAULT_FLAVORS],
            contacts: parsed.contacts || [],
            transactions: parsed.transactions || [],
            arApItems: parsed.arApItems || [],
            productionLogs: Array.isArray(parsed.productionLogs) ? parsed.productionLogs : []
          };
          saveData();
          renderAll();
          showToast('数据恢复成功');
        } catch (err) {
          showToast('备份文件格式无效');
        } finally {
          e.target.value = '';
        }
      };
      reader.readAsText(file);
    });

    document.getElementById('loadDemoDataBtn').addEventListener('click', () => {
      if (!confirm('载入锦糯香示例数据会替换当前账本数据，确定继续吗？')) return;
      loadDemoData();
    });

    document.getElementById('clearAllDataBtn').addEventListener('click', () => {
      if (!confirm('确定清空全部账目与产量数据？此操作不可撤销，建议先备份 JSON！')) return;
      data = defaultState();
      saveData();
      renderAll();
      showToast('已清空全部数据');
    });
  }

  if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    });
  }

  bindEvents();
  renderAll();
})();
