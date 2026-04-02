'use strict';

/* ─────────────────────────────────────────────
   MODULE 1: StorageManager
   Handles semua baca/tulis ke LocalStorage
───────────────────────────────────────────── */
const StorageManager = {
  KEYS: {
    TRANSACTIONS:      'ebv_transactions',
    SPENDING_LIMIT:    'ebv_spending_limit',
    CUSTOM_CATEGORIES: 'ebv_custom_categories',
    THEME:             'ebv_theme',
  },

  get(key) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  },

  set(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      console.error('LocalStorage write error:', e);
    }
  },

  getTransactions()      { return this.get(this.KEYS.TRANSACTIONS)      || []; },
  saveTransactions(data) { this.set(this.KEYS.TRANSACTIONS, data); },

  getSpendingLimit()     { return this.get(this.KEYS.SPENDING_LIMIT)    || 0; },
  saveSpendingLimit(val) { this.set(this.KEYS.SPENDING_LIMIT, val); },

  getCustomCategories()     { return this.get(this.KEYS.CUSTOM_CATEGORIES) || []; },
  saveCustomCategories(arr) { this.set(this.KEYS.CUSTOM_CATEGORIES, arr); },

  getTheme()      { return this.get(this.KEYS.THEME) || 'light'; },
  saveTheme(t)    { this.set(this.KEYS.THEME, t); },
};

/* ─────────────────────────────────────────────
   MODULE 2: TransactionManager
   Business logic untuk transaksi
───────────────────────────────────────────── */
const TransactionManager = {
  add(name, amount, category) {
    const transactions = StorageManager.getTransactions();
    const newItem = {
      id:        Date.now(),
      name:      name.trim(),
      amount:    parseFloat(amount),
      category:  category.trim(),
      createdAt: new Date().toISOString(),
    };
    transactions.push(newItem);
    StorageManager.saveTransactions(transactions);
    return newItem;
  },

  delete(id) {
    const transactions = StorageManager.getTransactions();
    const updated = transactions.filter(t => t.id !== id);
    StorageManager.saveTransactions(updated);
  },

  getAll() {
    return StorageManager.getTransactions();
  },

  getTotalAmount() {
    return this.getAll().reduce((sum, t) => sum + t.amount, 0);
  },

  getByCategory() {
    return this.getAll().reduce((acc, t) => {
      acc[t.category] = (acc[t.category] || 0) + t.amount;
      return acc;
    }, {});
  },

  getSorted(order) {
    const transactions = this.getAll();
    const sorted = [...transactions];
    switch (order) {
      case 'newest':      return sorted.sort((a, b) => b.id - a.id);
      case 'oldest':      return sorted.sort((a, b) => a.id - b.id);
      case 'amount-desc': return sorted.sort((a, b) => b.amount - a.amount);
      case 'amount-asc':  return sorted.sort((a, b) => a.amount - b.amount);
      case 'category':    return sorted.sort((a, b) => a.category.localeCompare(b.category));
      default:            return sorted;
    }
  },
};

/* ─────────────────────────────────────────────
   MODULE 3: ChartManager
   Mengelola Chart.js pie chart
───────────────────────────────────────────── */
const ChartManager = {
  instance: null,

  // Palette monokrom — abu gelap ke terang
  COLORS: [
    '#18181b', '#3f3f46', '#52525b',
    '#71717a', '#a1a1aa', '#d4d4d8',
    '#e4e4e7', '#f4f4f5',
  ],

  init() {
    const ctx = document.getElementById('spendingChart');
    if (!ctx) return;

    this.instance = new Chart(ctx, {
      type: 'pie',
      data: { labels: [], datasets: [{ data: [], backgroundColor: [], borderWidth: 2, borderColor: [] }] },
      options: {
        responsive: true,
        maintainAspectRatio: true,
        plugins: {
          legend: {
            position: 'bottom',
            labels: {
              font: { family: 'Plus Jakarta Sans', size: 11, weight: '600' },
              color: getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim(),
              padding: 16,
              usePointStyle: true,
              pointStyleWidth: 8,
            },
          },
          tooltip: {
            callbacks: {
              label(ctx) {
                const val = ctx.parsed;
                return ` ${ctx.label}: ${Formatter.currency(val)}`;
              },
            },
            bodyFont:  { family: 'Plus Jakarta Sans', size: 12 },
            titleFont: { family: 'Plus Jakarta Sans', size: 12, weight: '700' },
          },
        },
      },
    });
  },

  update(categoryData) {
    if (!this.instance) return;

    const labels = Object.keys(categoryData);
    const values = Object.values(categoryData);
    const isDark  = document.documentElement.getAttribute('data-theme') === 'dark';

    const bgColors     = labels.map((_, i) => this.COLORS[i % this.COLORS.length]);
    const borderColors = bgColors.map(c => isDark ? '#18181b' : '#ffffff');

    this.instance.data.labels = labels;
    this.instance.data.datasets[0].data            = values;
    this.instance.data.datasets[0].backgroundColor = bgColors;
    this.instance.data.datasets[0].borderColor     = borderColors;

    // Update legend color sesuai tema
    this.instance.options.plugins.legend.labels.color =
      getComputedStyle(document.documentElement).getPropertyValue('--text-secondary').trim();

    this.instance.update();

    const isEmpty = labels.length === 0;
    document.getElementById('chartEmpty').style.display   = isEmpty ? 'flex' : 'none';
    document.getElementById('spendingChart').style.display = isEmpty ? 'none' : 'block';
  },
};

/* ─────────────────────────────────────────────
   MODULE 4: Formatter
   Utility formatting angka & teks
───────────────────────────────────────────── */
const Formatter = {
  currency(amount) {
    return new Intl.NumberFormat('id-ID', {
      style:    'currency',
      currency: 'IDR',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  },

  sanitize(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  },
};

/* ─────────────────────────────────────────────
   MODULE 5: UIRenderer
   Semua DOM manipulation & render
───────────────────────────────────────────── */
const UIRenderer = {

  renderBalance() {
    const total     = TransactionManager.getTotalAmount();
    const limit     = StorageManager.getSpendingLimit();
    const el        = document.getElementById('totalBalance');
    const statusEl  = document.getElementById('limitStatus');
    const balCard   = document.querySelector('.balance-amount');

    el.textContent = Formatter.currency(total);

    if (limit > 0 && total > limit) {
      balCard.classList.add('over-limit');
      statusEl.textContent = `⚠ Melebihi limit (${Formatter.currency(limit)})`;
      document.querySelector('.dot-warning').style.background = '#52525b';
    } else if (limit > 0) {
      balCard.classList.remove('over-limit');
      statusEl.textContent = `Limit: ${Formatter.currency(limit)}`;
      document.querySelector('.dot-warning').style.background = '';
    } else {
      balCard.classList.remove('over-limit');
      statusEl.textContent = 'Limit belum diset';
    }

    const count = TransactionManager.getAll().length;
    document.getElementById('totalTransactions').textContent =
      `${count} transaksi`;
  },

  renderTransactionList() {
    const sortOrder  = document.getElementById('sortSelect').value;
    const limit      = StorageManager.getSpendingLimit();
    const list       = document.getElementById('transactionList');
    const emptyState = document.getElementById('emptyState');
    const transactions = TransactionManager.getSorted(sortOrder);

    list.innerHTML = '';

    if (transactions.length === 0) {
      emptyState.style.display = 'flex';
      return;
    }

    emptyState.style.display = 'none';

    transactions.forEach(t => {
      const isOverLimit  = limit > 0 && t.amount > limit;
      const overLimitBadge = isOverLimit
        ? `<span class="over-limit-badge">Over Limit</span>` : '';

      const li = document.createElement('li');
      li.className = `transaction-item${isOverLimit ? ' over-limit' : ''}`;
      li.setAttribute('data-id', t.id);
      li.innerHTML = `
        <div class="transaction-info">
          <div class="transaction-name">${Formatter.sanitize(t.name)}</div>
          <div class="transaction-amount">${Formatter.currency(t.amount)}</div>
          <div>
            <span class="transaction-badge">${Formatter.sanitize(t.category)}</span>
            ${overLimitBadge}
          </div>
        </div>
        <button class="btn-delete" data-id="${t.id}" aria-label="Hapus transaksi">Hapus</button>
      `;
      list.appendChild(li);
    });

    // Event delegation untuk delete
    list.querySelectorAll('.btn-delete').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const id = parseInt(e.target.getAttribute('data-id'));
        TransactionManager.delete(id);
        App.renderAll();
      });
    });
  },

  renderChart() {
    const categoryData = TransactionManager.getByCategory();
    ChartManager.update(categoryData);
  },

  renderCustomCategories() {
    const cats     = StorageManager.getCustomCategories();
    const listEl   = document.getElementById('customCategoryList');
    const selectEl = document.getElementById('itemCategory');

    // Hapus opsi custom lama
    selectEl.querySelectorAll('[data-custom="true"]').forEach(o => o.remove());

    listEl.innerHTML = '';

    cats.forEach(cat => {
      // Tambah ke dropdown
      const option = document.createElement('option');
      option.value = cat;
      option.textContent = `✏️ ${cat}`;
      option.setAttribute('data-custom', 'true');
      selectEl.appendChild(option);

      // Tampilkan di list manager
      const li = document.createElement('li');
      li.className = 'custom-category-item';
      li.innerHTML = `
        <span>${Formatter.sanitize(cat)}</span>
        <button class="btn-icon" data-cat="${Formatter.sanitize(cat)}" aria-label="Hapus kategori">✕</button>
      `;
      listEl.appendChild(li);
    });

    listEl.querySelectorAll('.btn-icon[data-cat]').forEach(btn => {
      btn.addEventListener('click', (e) => {
        const catName = e.target.getAttribute('data-cat');
        const updated = StorageManager.getCustomCategories().filter(c => c !== catName);
        StorageManager.saveCustomCategories(updated);
        UIRenderer.renderCustomCategories();
      });
    });
  },

  showError(msg) {
    const el = document.getElementById('formError');
    el.textContent = msg;
    setTimeout(() => { el.textContent = ''; }, 3000);
  },
};

/* ─────────────────────────────────────────────
   MODULE 6: ThemeManager
   Optional Challenge: Dark/Light Mode Toggle
───────────────────────────────────────────── */
const ThemeManager = {
  apply(theme) {
    document.documentElement.setAttribute('data-theme', theme);
    StorageManager.saveTheme(theme);

    const iconEl  = document.getElementById('themeIcon');
    const labelEl = document.getElementById('themeLabel');

    if (theme === 'dark') {
      iconEl.textContent  = '○';
      labelEl.textContent = 'Light';
    } else {
      iconEl.textContent  = '☽';
      labelEl.textContent = 'Dark';
    }

    // Update chart warna setelah tema berubah
    setTimeout(() => UIRenderer.renderChart(), 50);
  },

  toggle() {
    const current = StorageManager.getTheme();
    this.apply(current === 'light' ? 'dark' : 'light');
  },

  init() {
    this.apply(StorageManager.getTheme());
  },
};

/* ─────────────────────────────────────────────
   MODULE 7: FormHandler
   Validasi dan proses form input
───────────────────────────────────────────── */
const FormHandler = {
  init() {
    // Add Transaction
    document.getElementById('addTransactionBtn').addEventListener('click', () => {
      this.handleAdd();
    });

    // Enter key pada input
    ['itemName', 'itemAmount'].forEach(id => {
      document.getElementById(id).addEventListener('keypress', (e) => {
        if (e.key === 'Enter') this.handleAdd();
      });
    });

    // Category select change → tampilkan input custom jika dipilih "Custom"
    document.getElementById('itemCategory').addEventListener('change', (e) => {
      const isCustom = e.target.value === 'Custom';
      document.getElementById('customCategoryGroup').style.display = isCustom ? 'block' : 'none';
    });

    // Spending Limit input → auto save
    document.getElementById('spendingLimit').addEventListener('input', (e) => {
      const val = parseFloat(e.target.value) || 0;
      StorageManager.saveSpendingLimit(val);
      App.renderAll();
    });

    // Theme toggle
    document.getElementById('themeToggle').addEventListener('click', () => {
      ThemeManager.toggle();
    });

    // Sort select
    document.getElementById('sortSelect').addEventListener('change', () => {
      UIRenderer.renderTransactionList();
    });

    // Toggle Category Manager
    document.getElementById('addCategoryBtn').addEventListener('click', () => {
      const manager = document.getElementById('categoryManager');
      manager.style.display = manager.style.display === 'none' ? 'block' : 'none';
    });

    document.getElementById('closeCategoryManager').addEventListener('click', () => {
      document.getElementById('categoryManager').style.display = 'none';
    });

    // Add custom category
    document.getElementById('addNewCategoryBtn').addEventListener('click', () => {
      this.handleAddCategory();
    });

    document.getElementById('newCategoryInput').addEventListener('keypress', (e) => {
      if (e.key === 'Enter') this.handleAddCategory();
    });
  },

  handleAdd() {
    const name     = document.getElementById('itemName').value.trim();
    const amount   = document.getElementById('itemAmount').value.trim();
    let   category = document.getElementById('itemCategory').value;

    // Jika pilih custom, ambil dari input
    if (category === 'Custom') {
      const customName = document.getElementById('customCategoryName').value.trim();
      if (!customName) {
        UIRenderer.showError('Masukkan nama kategori custom.');
        return;
      }
      category = customName;
    }

    // Validasi
    if (!name)     { UIRenderer.showError('Nama item tidak boleh kosong.'); return; }
    if (!amount || isNaN(amount) || parseFloat(amount) <= 0) {
      UIRenderer.showError('Masukkan jumlah yang valid (lebih dari 0).');
      return;
    }
    if (!category) { UIRenderer.showError('Pilih kategori terlebih dahulu.'); return; }

    TransactionManager.add(name, amount, category);
    App.renderAll();

    // Reset form
    document.getElementById('itemName').value           = '';
    document.getElementById('itemAmount').value         = '';
    document.getElementById('itemCategory').value       = '';
    document.getElementById('customCategoryName').value = '';
    document.getElementById('customCategoryGroup').style.display = 'none';
    document.getElementById('itemName').focus();
  },

  handleAddCategory() {
    const input = document.getElementById('newCategoryInput');
    const name  = input.value.trim();

    if (!name) return;

    const existing = StorageManager.getCustomCategories();
    const defaultCats = ['Food', 'Transport', 'Fun'];

    if (defaultCats.includes(name) || existing.includes(name)) {
      alert(`Kategori "${name}" sudah ada.`);
      return;
    }

    existing.push(name);
    StorageManager.saveCustomCategories(existing);
    UIRenderer.renderCustomCategories();
    input.value = '';
    input.focus();
  },

  loadSavedLimit() {
    const limit = StorageManager.getSpendingLimit();
    if (limit > 0) {
      document.getElementById('spendingLimit').value = limit;
    }
  },
};

/* ─────────────────────────────────────────────
   APP — Entry Point
───────────────────────────────────────────── */
const App = {
  renderAll() {
    UIRenderer.renderBalance();
    UIRenderer.renderTransactionList();
    UIRenderer.renderChart();
  },

  init() {
    // Init tema dari storage
    ThemeManager.init();

    // Init chart
    ChartManager.init();

    // Load custom categories ke dropdown
    UIRenderer.renderCustomCategories();

    // Load saved spending limit
    FormHandler.loadSavedLimit();

    // Bind semua event listeners
    FormHandler.init();

    // Render initial state
    this.renderAll();

    console.log('[EBV] App initialized successfully.');
  },
};

// Jalankan saat DOM ready
document.addEventListener('DOMContentLoaded', () => App.init());
