/* ═══════════════════════════════════════════
   BUDGETVIZ — app.js
   Modules: StorageManager, TransactionManager,
            ChartManager, UIRenderer,
            MonthlyManager, ThemeManager,
            FormHandler, App
═══════════════════════════════════════════ */
'use strict';

/* ─────────────────────────────────────────
   STORAGE MANAGER
───────────────────────────────────────── */
const StorageManager = {
  KEYS: {
    TX:         'bv_transactions',
    LIMIT:      'bv_limit',
    CUSTOM_CAT: 'bv_custom_categories',
    THEME:      'bv_theme',
  },
  _get(k)      { try { const r = localStorage.getItem(k); return r ? JSON.parse(r) : null; } catch { return null; } },
  _set(k, v)   { try { localStorage.setItem(k, JSON.stringify(v)); } catch(e) { console.error(e); } },

  getTransactions()    { return this._get(this.KEYS.TX)         || []; },
  saveTx(d)            { this._set(this.KEYS.TX, d); },

  getLimit()           { return this._get(this.KEYS.LIMIT)      || 0; },
  saveLimit(v)         { this._set(this.KEYS.LIMIT, v); },

  getCustomCats()      { return this._get(this.KEYS.CUSTOM_CAT) || []; },
  saveCustomCats(a)    { this._set(this.KEYS.CUSTOM_CAT, a); },

  getTheme()           { return this._get(this.KEYS.THEME)      || 'dark'; },
  saveTheme(t)         { this._set(this.KEYS.THEME, t); },
};

/* ─────────────────────────────────────────
   TRANSACTION MANAGER
───────────────────────────────────────── */
const TxManager = {
  add(name, amount, category) {
    const list = StorageManager.getTransactions();
    const item = {
      id:        Date.now(),
      name:      name.trim(),
      amount:    parseFloat(amount),
      category:  category.trim(),
      createdAt: new Date().toISOString(),
    };
    list.push(item);
    StorageManager.saveTx(list);
    return item;
  },

  delete(id) {
    const updated = StorageManager.getTransactions().filter(t => t.id !== id);
    StorageManager.saveTx(updated);
  },

  getAll()         { return StorageManager.getTransactions(); },
  getTotal()       { return this.getAll().reduce((s, t) => s + t.amount, 0); },
  getAvg()         { const a = this.getAll(); return a.length ? this.getTotal() / a.length : 0; },

  getByCategory()  {
    return this.getAll().reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {});
  },

  getSorted(order) {
    const list = [...this.getAll()];
    const map  = {
      newest:       (a, b) => b.id - a.id,
      oldest:       (a, b) => a.id - b.id,
      'amount-desc':(a, b) => b.amount - a.amount,
      'amount-asc': (a, b) => a.amount - b.amount,
      category:     (a, b) => a.category.localeCompare(b.category),
    };
    return list.sort(map[order] || map.newest);
  },

  getForMonth(year, month) {
    return this.getAll().filter(t => {
      const d = new Date(t.createdAt);
      return d.getFullYear() === year && d.getMonth() === month;
    });
  },

  getDailyTotals(year, month) {
    const txs    = this.getForMonth(year, month);
    const days   = new Date(year, month + 1, 0).getDate();
    const totals = Array(days).fill(0);
    txs.forEach(t => {
      const day = new Date(t.createdAt).getDate() - 1;
      totals[day] += t.amount;
    });
    return totals;
  },
};

/* ─────────────────────────────────────────
   FORMATTER
───────────────────────────────────────── */
const Fmt = {
  currency(n) {
    return new Intl.NumberFormat('id-ID', {
      style: 'currency', currency: 'IDR',
      minimumFractionDigits: 0, maximumFractionDigits: 0,
    }).format(n);
  },
  sanitize(s) {
    const d = document.createElement('div');
    d.textContent = s;
    return d.innerHTML;
  },
  monthName(year, month) {
    return new Date(year, month, 1)
      .toLocaleDateString('id-ID', { month: 'long', year: 'numeric' });
  },
  shortDate(iso) {
    return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short' });
  },
};

/* ─────────────────────────────────────────
   CATEGORY COLOR HELPERS
───────────────────────────────────────── */
const CatColor = {
  // bg = used in light mode, soft = used in dark mode
  COLORS: [
    { bg: '#3d5a99', soft: '#c8d4f0' },  // slate blue
    { bg: '#2e7d52', soft: '#a8dfc0' },  // forest green
    { bg: '#b45309', soft: '#f6c97a' },  // amber
    { bg: '#b91c4a', soft: '#f5a8c0' },  // rose
    { bg: '#6d28d9', soft: '#d4bcf8' },  // violet
    { bg: '#0e7490', soft: '#a5d8e8' },  // teal
    { bg: '#92400e', soft: '#f0c89a' },  // brown
    { bg: '#374151', soft: '#c8cdd8' },  // slate gray
  ],
  _cache: {},
  _idx: 0,

  get(cat) {
    if (!this._cache[cat]) {
      this._cache[cat] = this.COLORS[this._idx % this.COLORS.length];
      this._idx++;
    }
    return this._cache[cat];
  },

  badgeClass(cat) {
    const map = { Food: 'cat-food', Transport: 'cat-transport', Fun: 'cat-fun' };
    return map[cat] || '';
  },
};

// Pre-assign default categories
CatColor.get('Food');
CatColor.get('Transport');
CatColor.get('Fun');

/* ─────────────────────────────────────────
   CHART MANAGER
───────────────────────────────────────── */
const ChartMgr = {
  pie:  null,
  bar:  null,

  _isDark() {
    return document.documentElement.getAttribute('data-theme') === 'dark';
  },

  _legendColor() {
    return getComputedStyle(document.documentElement).getPropertyValue('--text-2').trim() || '#4a5568';
  },

  initPie() {
    const ctx = document.getElementById('spendingChart');
    if (!ctx) return;
    // Destroy existing instance if any
    if (this.pie) { this.pie.destroy(); this.pie = null; }

    const isDark = this._isDark();
    this.pie = new Chart(ctx, {
      type: 'doughnut',
      data: {
        labels: [],
        datasets: [{
          data: [],
          backgroundColor: [],
          borderWidth: 3,
          borderColor: [],
        }],
      },
      options: {
        cutout: '65%',
        responsive: true,
        maintainAspectRatio: true,
        aspectRatio: 1,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: { family: 'Inter, Plus Jakarta Sans', size: 11, weight: '600' },
              padding: 18,
              usePointStyle: true,
              pointStyleWidth: 8,
              color: this._legendColor(),
            },
          },
          tooltip: {
            backgroundColor: isDark ? '#222222' : '#111111',
            titleColor: '#ffffff',
            bodyColor: '#cccccc',
            borderColor: '#333333',
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: { label: ctx => ` ${ctx.label}: ${Fmt.currency(ctx.parsed)}` },
            bodyFont:  { family: 'Inter, Plus Jakarta Sans', size: 12 },
            titleFont: { family: 'Inter, Plus Jakarta Sans', size: 12, weight: '700' },
          },
        },
      },
    });
  },

  initBar() {
    const ctx = document.getElementById('dailyChart');
    if (!ctx) return;
    // Destroy existing instance if any
    if (this.bar) { this.bar.destroy(); this.bar = null; }

    const isDark = this._isDark();
    this.bar = new Chart(ctx, {
      type: 'bar',
      data: {
        labels: [],
        datasets: [{
          data: [],
          backgroundColor: isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.6)',
          borderColor:     isDark ? 'rgba(255,255,255,0.7)'  : 'rgba(0,0,0,0.8)',
          borderWidth: 1,
          borderRadius: 5,
          hoverBackgroundColor: isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.85)',
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { display: false },
          tooltip: {
            backgroundColor: isDark ? '#222222' : '#111111',
            titleColor: '#ffffff',
            bodyColor: '#cccccc',
            borderColor: '#333333',
            borderWidth: 1,
            cornerRadius: 8,
            padding: 10,
            callbacks: { label: ctx => ` ${Fmt.currency(ctx.parsed.y)}` },
            bodyFont:  { family: 'Inter, Plus Jakarta Sans', size: 12 },
            titleFont: { family: 'Inter, Plus Jakarta Sans', size: 12, weight: '700' },
          },
        },
        scales: {
          x: {
            ticks: {
              font: { family: 'Inter, Plus Jakarta Sans', size: 10 },
              color: isDark ? '#666666' : '#999999',
              maxRotation: 0,
            },
            grid: { display: false },
          },
          y: {
            ticks: {
              font: { family: 'Inter, Plus Jakarta Sans', size: 10 },
              color: isDark ? '#666666' : '#999999',
              callback: v => v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v,
            },
            grid: { color: isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)' },
          },
        },
      },
    });
  },

  updatePie(catData) {
    if (!this.pie) return;
    const labels = Object.keys(catData);
    const values = Object.values(catData);
    const isDark = this._isDark();

    this.pie.data.labels = labels;
    this.pie.data.datasets[0].data = values;
    this.pie.data.datasets[0].backgroundColor = labels.map(l => {
      const color = CatColor.get(l);
      return isDark ? color.soft : color.bg;
    });
    this.pie.data.datasets[0].borderColor = labels.map(() => isDark ? '#141414' : '#ffffff');
    this.pie.options.plugins.legend.labels.color = this._legendColor();
    this.pie.options.plugins.tooltip.backgroundColor = isDark ? '#222222' : '#111111';
    this.pie.update();

    const isEmpty = labels.length === 0;
    document.getElementById('chartEmpty').style.display    = isEmpty ? 'flex'  : 'none';
    document.getElementById('spendingChart').style.display = isEmpty ? 'none'  : 'block';
  },

  updateBar(labels, data) {
    if (!this.bar) return;
    const isDark  = this._isDark();
    const hasData = data.some(v => v > 0);

    document.getElementById('dailyChart').style.display      = hasData ? 'block' : 'none';
    document.getElementById('dailyChartEmpty').style.display = hasData ? 'none'  : 'flex';

    this.bar.data.datasets[0].backgroundColor    = isDark ? 'rgba(255,255,255,0.55)' : 'rgba(0,0,0,0.6)';
    this.bar.data.datasets[0].borderColor        = isDark ? 'rgba(255,255,255,0.7)'  : 'rgba(0,0,0,0.8)';
    this.bar.data.datasets[0].hoverBackgroundColor = isDark ? 'rgba(255,255,255,0.8)' : 'rgba(0,0,0,0.85)';
    this.bar.options.scales.x.ticks.color        = isDark ? '#666666' : '#999999';
    this.bar.options.scales.y.ticks.color        = isDark ? '#666666' : '#999999';
    this.bar.options.scales.y.grid.color         = isDark ? 'rgba(255,255,255,0.04)' : 'rgba(0,0,0,0.06)';
    this.bar.options.plugins.tooltip.backgroundColor = isDark ? '#222222' : '#111111';

    this.bar.data.labels = labels;
    this.bar.data.datasets[0].data = data;
    this.bar.update();
  },

  // FIX: Re-init both charts so colors update correctly on theme switch
  refreshColors() {
    // Re-init pie with fresh theme colors
    this.initPie();
    UI.renderChart();

    // Re-init bar only if it exists (monthly tab was opened)
    if (document.getElementById('tab-monthly').classList.contains('active')) {
      this.initBar();
      MonthlyMgr.render();
    }
  },
};

/* ─────────────────────────────────────────
   UI RENDERER
───────────────────────────────────────── */
const UI = {
  renderStats() {
    const all   = TxManager.getAll();
    const total = TxManager.getTotal();
    const limit = StorageManager.getLimit();
    const avg   = TxManager.getAvg();

    document.getElementById('totalBalance').textContent = Fmt.currency(total);
    document.getElementById('totalCount').textContent   = all.length;
    document.getElementById('avgAmount').textContent    = Fmt.currency(avg);

    const statusEl = document.getElementById('limitStatus');
    const iconWrap = document.getElementById('limitIconWrap');
    const icon     = document.getElementById('limitIcon');

    if (limit <= 0) {
      statusEl.textContent  = 'Belum diset';
      iconWrap.className    = 'stat-icon-wrap bg-amber';
      icon.className        = 'bi bi-shield-check';
      statusEl.style.color  = '';
    } else if (total > limit) {
      statusEl.textContent  = `⚠ Over! (${Fmt.currency(limit)})`;
      statusEl.style.color  = 'var(--text-1)';
      iconWrap.className    = 'stat-icon-wrap bg-rose';
      icon.className        = 'bi bi-shield-exclamation';
    } else {
      statusEl.textContent  = `Aman (${Fmt.currency(limit)})`;
      statusEl.style.color  = 'var(--text-2)';
      iconWrap.className    = 'stat-icon-wrap bg-emerald';
      icon.className        = 'bi bi-shield-check';
    }
  },

  renderTxList(containerId, emptyId, transactions, showDelete = true) {
    const list  = document.getElementById(containerId);
    const empty = document.getElementById(emptyId);
    const limit = StorageManager.getLimit();

    list.innerHTML = '';

    if (transactions.length === 0) {
      if (empty) empty.style.display = 'flex';
      return;
    }
    if (empty) empty.style.display = 'none';

    transactions.forEach(t => {
      const isOver   = limit > 0 && t.amount > limit;
      const color    = CatColor.get(t.category);
      const badgeCls = CatColor.badgeClass(t.category);

      const li = document.createElement('li');
      li.className = `tx-item${isOver ? ' over-limit' : ''}`;

      li.innerHTML = `
        <span class="tx-cat-dot" style="background:${color.bg}"></span>
        <div class="tx-info">
          <div class="tx-name">${Fmt.sanitize(t.name)}</div>
          <div class="tx-meta">
            <span class="tx-amount">${Fmt.currency(t.amount)}</span>
            <span class="tx-badge ${badgeCls}">${Fmt.sanitize(t.category)}</span>
            ${isOver ? '<span class="tx-overlimit-badge"><i class="bi bi-exclamation-circle"></i> Over Limit</span>' : ''}
            <span class="tx-date">${Fmt.shortDate(t.createdAt)}</span>
          </div>
        </div>
        ${showDelete ? `<button class="btn btn-rose" data-id="${t.id}" aria-label="Hapus">
          <i class="bi bi-trash3"></i>
        </button>` : ''}
      `;
      list.appendChild(li);
    });

    if (showDelete) {
      list.querySelectorAll('.btn-rose[data-id]').forEach(btn => {
        btn.addEventListener('click', e => {
          const id = parseInt(e.currentTarget.getAttribute('data-id'));
          TxManager.delete(id);
          App.renderAll();
          // Also refresh monthly if it's active
          if (document.getElementById('tab-monthly').classList.contains('active')) {
            MonthlyMgr.render();
          }
        });
      });
    }
  },

  renderDashboardList() {
    const order = document.getElementById('sortSelect').value;
    this.renderTxList('transactionList', 'emptyState', TxManager.getSorted(order));
  },

  renderChart() {
    ChartMgr.updatePie(TxManager.getByCategory());
  },

  renderCustomCats() {
    const cats   = StorageManager.getCustomCats();
    const listEl = document.getElementById('customCategoryList');
    const selEl  = document.getElementById('itemCategory');

    // Remove old custom options (keep built-in ones)
    selEl.querySelectorAll('[data-custom]').forEach(o => o.remove());

    listEl.innerHTML = '';

    cats.forEach(cat => {
      // Add to dropdown (before the "Custom..." option)
      const customOpt = selEl.querySelector('option[value="Custom"]');
      const opt = document.createElement('option');
      opt.value = cat;
      opt.textContent = `✏️ ${cat}`;
      opt.setAttribute('data-custom', 'true');
      selEl.insertBefore(opt, customOpt);

      // Show in manager list
      const li = document.createElement('li');
      li.className = 'cat-item';
      li.innerHTML = `
        <span>${Fmt.sanitize(cat)}</span>
        <button class="cat-item-del" data-cat="${Fmt.sanitize(cat)}" aria-label="Hapus">
          <i class="bi bi-x-lg"></i>
        </button>
      `;
      listEl.appendChild(li);
    });

    listEl.querySelectorAll('.cat-item-del').forEach(btn => {
      btn.addEventListener('click', e => {
        const name    = e.currentTarget.getAttribute('data-cat');
        const updated = StorageManager.getCustomCats().filter(c => c !== name);
        StorageManager.saveCustomCats(updated);
        UI.renderCustomCats();
      });
    });
  },

  showError(msg) {
    const el = document.getElementById('formError');
    el.textContent = msg;
    el.style.color = 'var(--text-1)';
    el.style.animation = 'none';
    requestAnimationFrame(() => {
      el.style.animation = 'fadeSlide 0.3s ease';
    });
    setTimeout(() => { el.textContent = ''; }, 3500);
  },
};

/* ─────────────────────────────────────────
   MONTHLY MANAGER
───────────────────────────────────────── */
const MonthlyMgr = {
  year:  new Date().getFullYear(),
  month: new Date().getMonth(),

  prev() {
    if (this.month === 0) { this.month = 11; this.year--; }
    else this.month--;
    this.render();
  },

  next() {
    if (this.month === 11) { this.month = 0; this.year++; }
    else this.month++;
    this.render();
  },

  render() {
    const { year, month } = this;
    const txs    = TxManager.getForMonth(year, month);
    const total  = txs.reduce((s, t) => s + t.amount, 0);
    const days   = new Date(year, month + 1, 0).getDate();
    const avgDay = days > 0 ? total / days : 0;

    // Header
    document.getElementById('monthLabel').textContent = Fmt.monthName(year, month);

    // Stats
    document.getElementById('mTotalAmount').textContent = Fmt.currency(total);
    document.getElementById('mTotalCount').textContent  = txs.length;
    document.getElementById('mDailyAvg').textContent    = Fmt.currency(avgDay);

    // Top category
    const catData = txs.reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {});
    const topCat = Object.entries(catData).sort((a, b) => b[1] - a[1])[0];
    document.getElementById('mTopCategory').textContent = topCat ? topCat[0] : '—';

    // Transaction badge
    document.getElementById('mTxBadge').textContent = `${txs.length} item`;

    // Bar chart — init first if not yet
    if (!ChartMgr.bar) ChartMgr.initBar();
    const dailyTotals = TxManager.getDailyTotals(year, month);
    const labels      = Array.from({ length: days }, (_, i) => i + 1);
    ChartMgr.updateBar(labels, dailyTotals);

    // Category breakdown
    this.renderCatBreakdown(catData, total);

    // Monthly transaction list (sorted newest)
    const sorted = [...txs].sort((a, b) => b.id - a.id);
    UI.renderTxList('monthlyTransactionList', 'monthlyEmptyState', sorted, false);
  },

  renderCatBreakdown(catData, total) {
    const container = document.getElementById('catBreakdownList');
    container.innerHTML = '';

    const entries = Object.entries(catData).sort((a, b) => b[1] - a[1]);

    if (entries.length === 0) {
      container.innerHTML = `
        <div class="chart-empty" style="position:static;padding:32px 0;">
          <i class="bi bi-grid"></i><p>Belum ada data</p>
        </div>`;
      return;
    }

    entries.forEach(([cat, amt]) => {
      const pct   = total > 0 ? (amt / total * 100).toFixed(1) : 0;
      const color = CatColor.get(cat);

      const item = document.createElement('div');
      item.className = 'cat-break-item';
      item.innerHTML = `
        <div class="cat-break-dot" style="background:${color.bg}"></div>
        <div class="cat-break-info">
          <div class="cat-break-name">${Fmt.sanitize(cat)}</div>
          <div class="cat-break-bar-wrap">
            <div class="cat-break-bar" style="width:${pct}%;background:${color.bg}"></div>
          </div>
        </div>
        <div>
          <div class="cat-break-amount">${Fmt.currency(amt)}</div>
          <div class="cat-break-pct">${pct}%</div>
        </div>
      `;
      container.appendChild(item);
    });
  },
};

/* ─────────────────────────────────────────
   THEME MANAGER
───────────────────────────────────────── */
const ThemeMgr = {
  apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    StorageManager.saveTheme(theme);

    const icon  = document.getElementById('themeIcon');
    const label = document.getElementById('themeLabel');

    if (theme === 'dark') {
      icon.className  = 'bi bi-sun-fill';
      if (label) label.textContent = 'Light Mode';
    } else {
      icon.className  = 'bi bi-moon-stars-fill';
      if (label) label.textContent = 'Dark Mode';
    }

    // Refresh charts after CSS variables settle
    setTimeout(() => ChartMgr.refreshColors(), 80);
  },

  toggle() {
    this.apply(StorageManager.getTheme() === 'light' ? 'dark' : 'light');
  },

  init() {
    this.apply(StorageManager.getTheme());
  },
};

/* ─────────────────────────────────────────
   FORM HANDLER
───────────────────────────────────────── */
const FormHandler = {
  init() {
    // Add transaction
    document.getElementById('addTransactionBtn').addEventListener('click', () => this.handleAdd());

    // Enter keys on main inputs
    ['itemName', 'itemAmount', 'customCategoryName'].forEach(id => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('keypress', e => {
        if (e.key === 'Enter') this.handleAdd();
      });
    });

    // Category change → show/hide custom input
    document.getElementById('itemCategory').addEventListener('change', e => {
      const isCustom = e.target.value === 'Custom';
      document.getElementById('customCategoryGroup').style.display = isCustom ? 'block' : 'none';
      if (isCustom) document.getElementById('customCategoryName').focus();
    });

    // Spending limit auto-save on input
    document.getElementById('spendingLimit').addEventListener('input', e => {
      const val = parseFloat(e.target.value);
      StorageManager.saveLimit(isNaN(val) ? 0 : val);
      App.renderAll();
    });

    // Theme toggle
    document.getElementById('themeToggle').addEventListener('click', () => ThemeMgr.toggle());

    // Sort
    document.getElementById('sortSelect').addEventListener('change', () => UI.renderDashboardList());

    // Category manager toggle
    document.getElementById('addCategoryBtn').addEventListener('click', () => {
      const m = document.getElementById('categoryManager');
      m.style.display = m.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('closeCategoryManager').addEventListener('click', () => {
      document.getElementById('categoryManager').style.display = 'none';
    });

    // Add custom category
    document.getElementById('addNewCategoryBtn').addEventListener('click', () => this.handleAddCat());
    document.getElementById('newCategoryInput').addEventListener('keypress', e => {
      if (e.key === 'Enter') this.handleAddCat();
    });

    // Tab switching
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tab = btn.getAttribute('data-tab');
        document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
        btn.classList.add('active');
        document.getElementById(`tab-${tab}`).classList.add('active');

        // Init & render monthly tab on first open
        if (tab === 'monthly') {
          if (!ChartMgr.bar) ChartMgr.initBar();
          MonthlyMgr.render();
        }
      });
    });

    // Month navigation
    document.getElementById('prevMonth').addEventListener('click', () => MonthlyMgr.prev());
    document.getElementById('nextMonth').addEventListener('click', () => MonthlyMgr.next());

    // Load saved limit
    const savedLimit = StorageManager.getLimit();
    if (savedLimit > 0) document.getElementById('spendingLimit').value = savedLimit;
  },

  handleAdd() {
    const name   = document.getElementById('itemName').value.trim();
    const amount = document.getElementById('itemAmount').value.trim();
    let category = document.getElementById('itemCategory').value;

    // Handle "Custom" option from built-in dropdown
    if (category === 'Custom') {
      const custom = document.getElementById('customCategoryName').value.trim();
      if (!custom) { UI.showError('Masukkan nama kategori custom.'); return; }
      category = custom;
    }

    if (!name)                                    { UI.showError('Nama item tidak boleh kosong.'); return; }
    if (!amount || isNaN(amount) || +amount <= 0) { UI.showError('Masukkan jumlah yang valid (> 0).'); return; }
    if (!category)                                { UI.showError('Pilih kategori terlebih dahulu.'); return; }

    TxManager.add(name, amount, category);
    App.renderAll();

    // Reset form fields
    document.getElementById('itemName').value            = '';
    document.getElementById('itemAmount').value          = '';
    document.getElementById('itemCategory').value        = '';
    document.getElementById('customCategoryName').value  = '';
    document.getElementById('customCategoryGroup').style.display = 'none';
    document.getElementById('itemName').focus();
  },

  handleAddCat() {
    const input    = document.getElementById('newCategoryInput');
    const name     = input.value.trim();
    if (!name) return;

    const defaults = ['Food', 'Transport', 'Fun'];
    const existing = StorageManager.getCustomCats();

    if (defaults.includes(name) || existing.includes(name)) {
      UI.showError(`Kategori "${name}" sudah ada.`);
      return;
    }

    existing.push(name);
    StorageManager.saveCustomCats(existing);
    UI.renderCustomCats();
    input.value = '';
    input.focus();
  },
};

/* ─────────────────────────────────────────
   APP — ENTRY POINT
───────────────────────────────────────── */
const App = {
  renderAll() {
    UI.renderStats();
    UI.renderDashboardList();
    UI.renderChart();
  },

  init() {
    ThemeMgr.init();
    ChartMgr.initPie();
    UI.renderCustomCats();
    FormHandler.init();
    this.renderAll();
    console.log('[BudgetViz] ✅ App initialized.');
  },
};

document.addEventListener('DOMContentLoaded', () => App.init());