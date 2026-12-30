/**
 * ui.js — All DOM rendering for Budget Buddy
 *
 * This module owns every element that gets re-rendered when state changes.
 * It is intentionally side-effect-only: it reads state and writes the DOM.
 * Business logic stays in store.js / budget.js / periods.js.
 */

import { store }                                from './store.js';
import { formatPeso, parsePesoCentavos,
         computeBudgetStatus }                  from './budget.js';
import { periodBounds, periodLabel, toDateString,
         todayString, today, fromDateString,
         isCurrentPeriod }                      from './periods.js';
import { exportJSON, exportCSV, parseImportFile } from './export.js';

// ─── category config ────────────────────────────────────────────────────────

export const CATEGORIES = [
  { id: 'Food',           emoji: '🍚' },
  { id: 'Transportation', emoji: '🚌' },
  { id: 'School',         emoji: '📚' },
  { id: 'Bills',          emoji: '💡' },
  { id: 'Shopping',       emoji: '🛍️' },
  { id: 'Health',         emoji: '💊' },
  { id: 'Others',         emoji: '📦' },
];

export const CATEGORY_COLORS = {
  Food:           '#f97316',
  Transportation: '#3b82f6',
  School:         '#8b5cf6',
  Bills:          '#ef4444',
  Shopping:       '#ec4899',
  Health:         '#10b981',
  Others:         '#6b7280',
};

function catEmoji(id) {
  return CATEGORIES.find(c => c.id === id)?.emoji ?? '📦';
}

// ─── DOM refs ───────────────────────────────────────────────────────────────

const $ = id => document.getElementById(id);

// ─── theme ──────────────────────────────────────────────────────────────────

export function applyTheme(theme) {
  document.documentElement.dataset.theme =
    theme === 'auto'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : theme;
}

// ─── main render ────────────────────────────────────────────────────────────

export function render(state) {
  applyTheme(state.theme);
  renderHeader(state);
  renderSummaryCards(state);
  renderBudgetBar(state);
  renderPeriodNav(state);
  renderCategoryBreakdown(state);
  renderExpenseList(state);
}

// ─── header ─────────────────────────────────────────────────────────────────

function renderHeader(state) {
  const sel = $('theme-select');
  if (sel) sel.value = state.theme;
}

// ─── summary cards ──────────────────────────────────────────────────────────

function renderSummaryCards(state) {
  // Always show today + current month regardless of period view
  _renderTodayTotal(state);
  _renderMonthTotal(state);
}

function _renderTodayTotal(state) {
  const el = $('today-total');
  if (!el) return;
  // Filter from full list that match today (day view may already match)
  const ts = todayString();
  const total = state.expenses
    .filter(e => e.date === ts)
    .reduce((s, e) => s + e.amountCentavos, 0);

  // If the period IS today, show the period total; otherwise it's decorative
  const isDay = state.periodType === 'day' && isCurrentPeriod('day', state.periodAnchor);
  el.textContent = formatPeso(isDay ? state.expenses.reduce((s,e)=>s+e.amountCentavos,0) : total);
}

function _renderMonthTotal(state) {
  const el = $('month-total');
  if (!el) return;
  const isMonth = state.periodType === 'month' && isCurrentPeriod('month', state.periodAnchor);
  if (isMonth) {
    el.textContent = formatPeso(state.expenses.reduce((s,e)=>s+e.amountCentavos,0));
  } else {
    // Fetch from the period that IS the current month asynchronously
    const { start, end } = periodBounds('month', today());
    import('./db.js').then(m => m.default.getExpensesByDateRange(
      toDateString(start), toDateString(end)
    )).then(exps => {
      el.textContent = formatPeso(exps.reduce((s,e)=>s+e.amountCentavos,0));
    });
  }
}

// ─── budget bar ─────────────────────────────────────────────────────────────

function renderBudgetBar(state) {
  const wrap = $('budget-section');
  if (!wrap) return;

  if (!state.monthlyBudget) {
    wrap.classList.add('hidden');
    return;
  }

  wrap.classList.remove('hidden');

  // Always compute budget against the current calendar month's data
  const { start, end } = periodBounds('month', today());
  import('./db.js').then(m => m.default.getExpensesByDateRange(
    toDateString(start), toDateString(end)
  )).then(exps => {
    const status = computeBudgetStatus(state.monthlyBudget, exps);

    const bar   = $('budget-bar-fill');
    const label = $('budget-label');
    const badge = $('budget-badge');

    const pct = Math.min(status.usedFraction * 100, 100).toFixed(1);
    if (bar) {
      bar.style.width = `${pct}%`;
      bar.className   = 'budget-bar-fill' +
        (status.isOver    ? ' over'    :
         status.isWarning ? ' warning' : '');
    }

    if (label) {
      if (status.isOver) {
        label.textContent = `Over by ${formatPeso(Math.abs(status.remainingCentavos))}`;
      } else {
        label.textContent = `${formatPeso(status.remainingCentavos)} remaining of ${formatPeso(status.budgetCentavos)}`;
      }
    }

    if (badge) {
      badge.className  = 'budget-badge' +
        (status.isOver ? ' over' : status.isWarning ? ' warning' : '');
      badge.textContent = `${pct}%`;
    }
  });
}

// ─── period navigation ──────────────────────────────────────────────────────

function renderPeriodNav(state) {
  const label = $('period-label');
  if (label) label.textContent = periodLabel(state.periodType, state.periodAnchor);

  // Active tab highlight
  document.querySelectorAll('.period-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.period === state.periodType);
  });

  // Hide "next" button when already at or beyond current period
  const nextBtn = $('period-next');
  if (nextBtn) {
    nextBtn.disabled = isCurrentPeriod(state.periodType, state.periodAnchor);
  }
}

// ─── category breakdown ─────────────────────────────────────────────────────

function renderCategoryBreakdown(state) {
  const container = $('category-breakdown');
  if (!container) return;

  const total = state.expenses.reduce((s, e) => s + e.amountCentavos, 0);

  if (total === 0) {
    container.innerHTML = '<p class="empty-state">No expenses in this period.</p>';
    return;
  }

  // Aggregate by category
  const map = {};
  for (const e of state.expenses) {
    map[e.category] = (map[e.category] || 0) + e.amountCentavos;
  }

  // Sort descending
  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);

  container.innerHTML = sorted.map(([cat, cents]) => {
    const pct   = ((cents / total) * 100).toFixed(1);
    const color = CATEGORY_COLORS[cat] || '#6b7280';
    return `
      <div class="cat-row">
        <div class="cat-label">
          <span class="cat-emoji">${catEmoji(cat)}</span>
          <span class="cat-name">${cat}</span>
          <span class="cat-pct">${pct}%</span>
        </div>
        <div class="cat-bar-bg">
          <div class="cat-bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
        <div class="cat-amount">${formatPeso(cents)}</div>
      </div>`;
  }).join('');
}

// ─── expense list ────────────────────────────────────────────────────────────

function renderExpenseList(state) {
  const container = $('expense-list');
  if (!container) return;

  if (state.expenses.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">💸</span>
        <p>No expenses yet for this period.</p>
        <p class="empty-hint">Tap <strong>+ Add Expense</strong> to get started.</p>
      </div>`;
    return;
  }

  // Group by date
  const groups = {};
  for (const e of state.expenses) {
    if (!groups[e.date]) groups[e.date] = [];
    groups[e.date].push(e);
  }

  const html = Object.entries(groups)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => {
      const dayTotal = items.reduce((s, e) => s + e.amountCentavos, 0);
      const dateLabel = _formatDateLabel(date);

      const rows = items.map(e => `
        <div class="expense-item" data-id="${e.id}">
          <div class="expense-left">
            <span class="expense-emoji">${catEmoji(e.category)}</span>
            <div class="expense-info">
              <span class="expense-category">${e.category}</span>
              ${e.note ? `<span class="expense-note">${_escapeHtml(e.note)}</span>` : ''}
            </div>
          </div>
          <div class="expense-right">
            <span class="expense-amount">${formatPeso(e.amountCentavos)}</span>
            <div class="expense-actions">
              <button class="btn-icon edit-btn" data-id="${e.id}" aria-label="Edit expense" title="Edit">✏️</button>
              <button class="btn-icon delete-btn" data-id="${e.id}" aria-label="Delete expense" title="Delete">🗑️</button>
            </div>
          </div>
        </div>`).join('');

      return `
        <div class="date-group">
          <div class="date-header">
            <span class="date-label">${dateLabel}</span>
            <span class="date-total">${formatPeso(dayTotal)}</span>
          </div>
          ${rows}
        </div>`;
    }).join('');

  container.innerHTML = html;
}

// ─── expense form (modal) ───────────────────────────────────────────────────

export function openExpenseModal(expense = null) {
  const modal    = $('expense-modal');
  const title    = $('modal-title');
  const form     = $('expense-form');
  const amtIn    = $('input-amount');
  const catIn    = $('input-category');
  const dateIn   = $('input-date');
  const noteIn   = $('input-note');
  const idIn     = $('input-id');
  const submitBtn = $('submit-btn');

  if (!modal) return;

  // Populate category options
  const catSel = $('input-category');
  if (catSel && !catSel.options.length) {
    for (const c of CATEGORIES) {
      const opt   = document.createElement('option');
      opt.value   = c.id;
      opt.textContent = `${c.emoji} ${c.id}`;
      catSel.appendChild(opt);
    }
  }

  if (expense) {
    title.textContent   = 'Edit Expense';
    submitBtn.textContent = 'Save Changes';
    amtIn.value  = (expense.amountCentavos / 100).toFixed(2);
    catIn.value  = expense.category;
    dateIn.value = expense.date;
    noteIn.value = expense.note || '';
    idIn.value   = expense.id;
  } else {
    title.textContent   = 'Add Expense';
    submitBtn.textContent = 'Add Expense';
    form.reset();
    dateIn.value = todayString();
    idIn.value   = '';
    if (catSel) catSel.value = 'Food';
  }

  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  amtIn.focus();
}

export function closeExpenseModal() {
  const modal = $('expense-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
  store.cancelEditing();
}

// ─── settings panel ─────────────────────────────────────────────────────────

export function openSettings() {
  const panel = $('settings-panel');
  if (panel) {
    panel.classList.remove('hidden');
    panel.setAttribute('aria-hidden', 'false');
    _populateSettingsForm();
  }
}

export function closeSettings() {
  const panel = $('settings-panel');
  if (panel) {
    panel.classList.add('hidden');
    panel.setAttribute('aria-hidden', 'true');
  }
}

function _populateSettingsForm() {
  const { monthlyBudget, theme } = store.state;
  const budgetIn = $('settings-budget');
  const themeIn  = $('settings-theme');
  if (budgetIn) budgetIn.value = monthlyBudget ? (monthlyBudget / 100).toFixed(2) : '';
  if (themeIn)  themeIn.value  = theme;
}

// ─── toast notifications ────────────────────────────────────────────────────

let _toastTimer;

export function showToast(message, type = 'info') {
  const toast = $('toast');
  if (!toast) return;
  clearTimeout(_toastTimer);
  toast.textContent = message;
  toast.className   = `toast toast-${type} show`;
  _toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
}

// ─── confirmation dialog ────────────────────────────────────────────────────

export function confirm(message) {
  return new Promise(resolve => {
    const dialog  = $('confirm-dialog');
    const msgEl   = $('confirm-message');
    const yesBtn  = $('confirm-yes');
    const noBtn   = $('confirm-no');

    if (!dialog) { resolve(window.confirm(message)); return; }

    msgEl.textContent = message;
    dialog.classList.remove('hidden');
    dialog.setAttribute('aria-hidden', 'false');

    function cleanup(result) {
      dialog.classList.add('hidden');
      dialog.setAttribute('aria-hidden', 'true');
      yesBtn.removeEventListener('click', onYes);
      noBtn.removeEventListener('click',  onNo);
      resolve(result);
    }

    function onYes() { cleanup(true);  }
    function onNo()  { cleanup(false); }

    yesBtn.addEventListener('click', onYes);
    noBtn.addEventListener('click',  onNo);
  });
}

// ─── private helpers ────────────────────────────────────────────────────────

function _formatDateLabel(dateStr) {
  const d   = fromDateString(dateStr);
  const t   = today();
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0)  return 'Today';
  if (diff === -1) return 'Yesterday';

  return d.toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric'
  });
}

function _escapeHtml(str) {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
