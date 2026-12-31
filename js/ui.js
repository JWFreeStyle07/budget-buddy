/**
 * ui.js — All DOM rendering for Budget Buddy
 */

import { store }                                  from './store.js';
import { formatPeso, parsePesoCentavos,
         computeBudgetStatus }                    from './budget.js';
import { periodBounds, periodLabel, toDateString,
         todayString, today, fromDateString,
         isCurrentPeriod }                        from './periods.js';
import { exportJSON, exportCSV, parseImportFile } from './export.js';
import { computeSavingsSchedule, timeLeftLabel,
         currentPeriodKey, recentPeriodKeys }     from './goals.js';

// ─── default category suggestions ──────────────────────────────────────────
// These are shown as quick-pick chips in the expense form.
// The user can also type anything they want.

export const DEFAULT_CATEGORIES = [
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
  return DEFAULT_CATEGORIES.find(c => c.id === id)?.emoji ?? '🏷️';
}

function catColor(id) {
  return CATEGORY_COLORS[id] || '#6b7280';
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
  renderGoalsList(state);
}

// ─── header ─────────────────────────────────────────────────────────────────

function renderHeader(state) {
  const sel = $('theme-select');
  if (sel) sel.value = state.theme;
}

// ─── summary cards ──────────────────────────────────────────────────────────

function renderSummaryCards(state) {
  _renderTodayTotal(state);
  _renderMonthTotal(state);
}

function _renderTodayTotal(state) {
  const el = $('today-total');
  if (!el) return;
  const ts    = todayString();
  const isDay = state.periodType === 'day' && isCurrentPeriod('day', state.periodAnchor);
  const total = isDay
    ? state.expenses.reduce((s, e) => s + e.amountCentavos, 0)
    : state.expenses.filter(e => e.date === ts).reduce((s, e) => s + e.amountCentavos, 0);
  el.textContent = formatPeso(total);
}

function _renderMonthTotal(state) {
  const el = $('month-total');
  if (!el) return;
  const isMonth = state.periodType === 'month' && isCurrentPeriod('month', state.periodAnchor);
  if (isMonth) {
    el.textContent = formatPeso(state.expenses.reduce((s, e) => s + e.amountCentavos, 0));
  } else {
    const { start, end } = periodBounds('month', today());
    import('./db.js').then(m => m.default.getExpensesByDateRange(
      toDateString(start), toDateString(end)
    )).then(exps => {
      el.textContent = formatPeso(exps.reduce((s, e) => s + e.amountCentavos, 0));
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

  const { start, end } = periodBounds('month', today());
  import('./db.js').then(m => m.default.getExpensesByDateRange(
    toDateString(start), toDateString(end)
  )).then(exps => {
    const status = computeBudgetStatus(state.monthlyBudget, exps);
    const bar    = $('budget-bar-fill');
    const label  = $('budget-label');
    const badge  = $('budget-badge');
    const pct    = Math.min(status.usedFraction * 100, 100).toFixed(1);

    if (bar) {
      bar.style.width = `${pct}%`;
      bar.className   = 'budget-bar-fill' +
        (status.isOver ? ' over' : status.isWarning ? ' warning' : '');
    }
    if (label) {
      label.textContent = status.isOver
        ? `Over by ${formatPeso(Math.abs(status.remainingCentavos))}`
        : `${formatPeso(status.remainingCentavos)} remaining of ${formatPeso(status.budgetCentavos)}`;
    }
    if (badge) {
      badge.className   = 'budget-badge' + (status.isOver ? ' over' : status.isWarning ? ' warning' : '');
      badge.textContent = `${pct}%`;
    }
  });
}

// ─── period navigation ──────────────────────────────────────────────────────

function renderPeriodNav(state) {
  const label = $('period-label');
  if (label) label.textContent = periodLabel(state.periodType, state.periodAnchor);

  document.querySelectorAll('.period-tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.period === state.periodType);
  });

  const nextBtn = $('period-next');
  if (nextBtn) nextBtn.disabled = isCurrentPeriod(state.periodType, state.periodAnchor);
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

  const map = {};
  for (const e of state.expenses) {
    map[e.category] = (map[e.category] || 0) + e.amountCentavos;
  }

  const sorted = Object.entries(map).sort((a, b) => b[1] - a[1]);

  container.innerHTML = sorted.map(([cat, cents]) => {
    const pct   = ((cents / total) * 100).toFixed(1);
    const color = catColor(cat);
    return `
      <div class="cat-row">
        <div class="cat-label">
          <span class="cat-emoji">${catEmoji(cat)}</span>
          <span class="cat-name">${_escapeHtml(cat)}</span>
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

  const groups = {};
  for (const e of state.expenses) {
    if (!groups[e.date]) groups[e.date] = [];
    groups[e.date].push(e);
  }

  const html = Object.entries(groups)
    .sort((a, b) => b[0].localeCompare(a[0]))
    .map(([date, items]) => {
      const dayTotal  = items.reduce((s, e) => s + e.amountCentavos, 0);
      const dateLabel = _formatDateLabel(date);

      const rows = items.map(e => `
        <div class="expense-item" data-id="${e.id}">
          <div class="expense-left">
            <span class="expense-emoji">${catEmoji(e.category)}</span>
            <div class="expense-info">
              <span class="expense-category">${_escapeHtml(e.category)}</span>
              ${e.note ? `<span class="expense-note">${_escapeHtml(e.note)}</span>` : ''}
            </div>
          </div>
          <div class="expense-right">
            <span class="expense-amount">${formatPeso(e.amountCentavos)}</span>
            <div class="expense-actions">
              <button class="btn-icon edit-btn"   data-id="${e.id}" aria-label="Edit expense"   title="Edit">✏️</button>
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

// ─── goals list ─────────────────────────────────────────────────────────────

export function renderGoalsList(state) {
  const container = $('goals-list');
  if (!container) return;

  if (!state.goals || state.goals.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🎯</span>
        <p>No savings goals yet.</p>
        <p class="empty-hint">Tap <strong>+ Add Goal</strong> to create one.</p>
      </div>`;
    return;
  }

  container.innerHTML = state.goals.map(goal => {
    const schedule = computeSavingsSchedule(goal.targetCentavos, goal.targetDate);
    const label    = timeLeftLabel(goal.targetDate);

    if (schedule.isReached) {
      return `
        <div class="goal-card goal-reached" data-id="${goal.id}">
          <div class="goal-header">
            <span class="goal-name">🎉 ${_escapeHtml(goal.name)}</span>
            <div class="goal-actions">
              <button class="btn-icon edit-goal-btn"   data-id="${goal.id}" aria-label="Edit goal"   title="Edit">✏️</button>
              <button class="btn-icon delete-goal-btn" data-id="${goal.id}" aria-label="Delete goal" title="Delete">🗑️</button>
            </div>
          </div>
          <div class="goal-target">${formatPeso(goal.targetCentavos)}</div>
          <div class="goal-reached-label">Target date reached!</div>
        </div>`;
    }

    // Build checklist rows for day, week, month
    const checklist = _buildChecklist(goal, schedule, state);

    return `
      <div class="goal-card" data-id="${goal.id}">
        <div class="goal-header">
          <span class="goal-name">🎯 ${_escapeHtml(goal.name)}</span>
          <div class="goal-actions">
            <button class="btn-icon edit-goal-btn"   data-id="${goal.id}" aria-label="Edit goal"   title="Edit">✏️</button>
            <button class="btn-icon delete-goal-btn" data-id="${goal.id}" aria-label="Delete goal" title="Delete">🗑️</button>
          </div>
        </div>

        <div class="goal-target-row">
          <span class="goal-target-label">Target</span>
          <span class="goal-target-amount">${formatPeso(goal.targetCentavos)}</span>
        </div>

        <div class="goal-date-row">
          <span class="goal-date-label">📅 ${goal.targetDate}</span>
          <span class="goal-time-left">${label}</span>
        </div>

        <div class="goal-schedule">
          <div class="goal-schedule-item">
            <span class="goal-schedule-value">${formatPeso(schedule.daily)}</span>
            <span class="goal-schedule-unit">/ day</span>
          </div>
          <div class="goal-schedule-divider"></div>
          <div class="goal-schedule-item">
            <span class="goal-schedule-value">${formatPeso(schedule.weekly)}</span>
            <span class="goal-schedule-unit">/ week</span>
          </div>
          <div class="goal-schedule-divider"></div>
          <div class="goal-schedule-item">
            <span class="goal-schedule-value">${formatPeso(schedule.monthly)}</span>
            <span class="goal-schedule-unit">/ month</span>
          </div>
        </div>

        <div class="goal-days-left">${schedule.daysLeft} days to go</div>

        ${checklist}
      </div>`;
  }).join('');
}

function _buildChecklist(goal, schedule, state) {
  // Show three sections: daily (last 7), weekly (last 8), monthly (last 8)
  const frequencies = [
    { freq: 'day',   amount: schedule.daily,   label: 'Daily savings' },
    { freq: 'week',  amount: schedule.weekly,  label: 'Weekly savings' },
    { freq: 'month', amount: schedule.monthly, label: 'Monthly savings' },
  ];

  const sections = frequencies.map(({ freq, amount, label }) => {
    const periods = recentPeriodKeys(freq, goal.createdAt, freq === 'day' ? 7 : 8);
    if (periods.length === 0) return '';

    const checkedCount = periods.filter(p => store.isChecked(goal.id, p.key)).length;

    const rows = periods.map(({ key, label: periodLabel }) => {
      const checked = store.isChecked(goal.id, key);
      return `
        <div class="goal-check-row ${checked ? 'checked' : ''}"
             data-goal-id="${goal.id}"
             data-period-key="${_escapeHtml(key)}"
             role="checkbox"
             aria-checked="${checked}"
             tabindex="0">
          <span class="goal-check-box" aria-hidden="true">${checked ? '✓' : ''}</span>
          <span class="goal-check-label">${_escapeHtml(periodLabel)}</span>
          <span class="goal-check-amount">${formatPeso(amount)}</span>
        </div>`;
    }).join('');

    return `
      <div class="goal-checklist-freq" data-freq="${freq}">
        <div class="goal-checklist-title">${label} — ${formatPeso(amount)}</div>
        <div class="goal-checklist-items">${rows}</div>
        <div class="goal-checklist-progress">
          <strong>${checkedCount}</strong> of ${periods.length} periods saved
        </div>
      </div>`;
  });

  return `<div class="goal-checklist">${sections.join('')}</div>`;
}

// ─── expense form (modal) ───────────────────────────────────────────────────

export function openExpenseModal(expense = null) {
  const modal     = $('expense-modal');
  const title     = $('modal-title');
  const form      = $('expense-form');
  const amtIn     = $('input-amount');
  const dateIn    = $('input-date');
  const noteIn    = $('input-note');
  const idIn      = $('input-id');
  const submitBtn = $('submit-btn');
  const catInput  = $('input-category-text');

  if (!modal) return;

  _buildCategoryChips();

  if (expense) {
    title.textContent     = 'Edit Expense';
    submitBtn.textContent = 'Save Changes';
    amtIn.value           = (expense.amountCentavos / 100).toFixed(2);
    dateIn.value          = expense.date;
    noteIn.value          = expense.note || '';
    idIn.value            = expense.id;
    if (catInput) catInput.value = expense.category;
    _setActiveChip(expense.category);
  } else {
    title.textContent     = 'Add Expense';
    submitBtn.textContent = 'Add Expense';
    form.reset();
    dateIn.value = todayString();
    idIn.value   = '';
    if (catInput) catInput.value = 'Food';
    _setActiveChip('Food');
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

// ─── goal form (modal) ──────────────────────────────────────────────────────

export function openGoalModal(goal = null) {
  const modal     = $('goal-modal');
  const title     = $('goal-modal-title');
  const form      = $('goal-form');
  const nameIn    = $('input-goal-name');
  const amtIn     = $('input-goal-amount');
  const dateIn    = $('input-goal-date');
  const idIn      = $('input-goal-id');
  const submitBtn = $('goal-submit-btn');

  if (!modal) return;

  if (goal) {
    title.textContent     = 'Edit Goal';
    submitBtn.textContent = 'Save Changes';
    nameIn.value          = goal.name;
    amtIn.value           = (goal.targetCentavos / 100).toFixed(2);
    dateIn.value          = goal.targetDate;
    idIn.value            = goal.id;
  } else {
    title.textContent     = 'New Savings Goal';
    submitBtn.textContent = 'Create Goal';
    form.reset();
    idIn.value = '';
  }

  modal.classList.remove('hidden');
  modal.setAttribute('aria-hidden', 'false');
  nameIn.focus();
}

export function closeGoalModal() {
  const modal = $('goal-modal');
  if (!modal) return;
  modal.classList.add('hidden');
  modal.setAttribute('aria-hidden', 'true');
  store.cancelEditingGoal();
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

// ─── toast ───────────────────────────────────────────────────────────────────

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
    const dialog = $('confirm-dialog');
    const msgEl  = $('confirm-message');
    const yesBtn = $('confirm-yes');
    const noBtn  = $('confirm-no');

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

// ─── category combobox helpers ───────────────────────────────────────────────

let _chipsBuilt = false;

function _buildCategoryChips() {
  const container = $('category-chips');
  if (!container || _chipsBuilt) return;
  _chipsBuilt = true;

  for (const c of DEFAULT_CATEGORIES) {
    const btn = document.createElement('button');
    btn.type          = 'button';
    btn.className     = 'cat-chip';
    btn.dataset.cat   = c.id;
    btn.textContent   = `${c.emoji} ${c.id}`;
    btn.addEventListener('click', () => {
      const inp = $('input-category-text');
      if (inp) inp.value = c.id;
      _setActiveChip(c.id);
    });
    container.appendChild(btn);
  }

  // Sync chips when user types a custom value
  const inp = $('input-category-text');
  inp?.addEventListener('input', () => _setActiveChip(inp.value));
}

function _setActiveChip(value) {
  document.querySelectorAll('.cat-chip').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.cat === value);
  });
}

// ─── private helpers ────────────────────────────────────────────────────────

function _formatDateLabel(dateStr) {
  const d    = fromDateString(dateStr);
  const t    = today();
  const diff = Math.round((d - t) / 86400000);
  if (diff === 0)  return 'Today';
  if (diff === -1) return 'Yesterday';
  return d.toLocaleDateString('en-PH', {
    weekday: 'short', month: 'short', day: 'numeric', year: 'numeric',
  });
}

function _escapeHtml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
