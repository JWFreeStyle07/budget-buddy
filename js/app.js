/**
 * app.js — Entry point for Budget Buddy
 */

import { store }             from './store.js';
import { shiftPeriod }       from './periods.js';
import { parsePesoCentavos } from './budget.js';
import { exportJSON, exportCSV, parseImportFile } from './export.js';
import {
  render,
  applyTheme,
  openExpenseModal,
  closeExpenseModal,
  openGoalModal,
  closeGoalModal,
  openSettings,
  closeSettings,
  showToast,
  confirm as uiConfirm,
} from './ui.js';

// ─── boot ───────────────────────────────────────────────────────────────────

async function boot() {
  document.getElementById('app-loading')?.classList.remove('hidden');

  try {
    await store.init();
  } catch (err) {
    console.error('Failed to open database:', err);
    showToast('Could not open the database. Try reloading.', 'error');
    return;
  }

  document.getElementById('app-loading')?.classList.add('hidden');
  document.getElementById('app-shell')?.classList.remove('hidden');

  render(store.state);
  store.subscribe(render);

  _wireNav();
  _wireExpenseForm();
  _wireExpenseList();
  _wireGoalForm();
  _wireGoalsList();
  _wireSettings();
  _wireFAB();
  _wireKeyboard();
  _registerSW();

  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (store.state.theme === 'auto') applyTheme('auto');
  });
}

// ─── period navigation ───────────────────────────────────────────────────────

function _wireNav() {
  document.querySelectorAll('.period-tab').forEach(btn => {
    btn.addEventListener('click', () => store.setPeriodType(btn.dataset.period));
  });

  document.getElementById('period-prev')?.addEventListener('click', () => {
    const { periodType, periodAnchor } = store.state;
    store.setPeriodAnchor(shiftPeriod(periodType, periodAnchor, -1));
  });

  document.getElementById('period-next')?.addEventListener('click', () => {
    const { periodType, periodAnchor } = store.state;
    store.setPeriodAnchor(shiftPeriod(periodType, periodAnchor, +1));
  });
}

// ─── expense form ────────────────────────────────────────────────────────────

function _wireExpenseForm() {
  document.getElementById('modal-close')?.addEventListener('click',  closeExpenseModal);
  document.getElementById('modal-overlay')?.addEventListener('click', closeExpenseModal);

  document.getElementById('expense-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const amtRaw   = document.getElementById('input-amount').value.trim();
    const catRaw   = document.getElementById('input-category-text').value.trim();
    const date     = document.getElementById('input-date').value;
    const note     = document.getElementById('input-note').value.trim();
    const idRaw    = document.getElementById('input-id').value;

    // Validate amount
    const centavos = parsePesoCentavos(amtRaw);
    if (isNaN(centavos) || centavos <= 0) {
      showToast('Please enter a valid amount greater than ₱0.', 'error');
      document.getElementById('input-amount').focus();
      return;
    }

    // Validate category
    const category = catRaw || 'Others';
    if (category.length > 50) {
      showToast('Category name is too long (max 50 characters).', 'error');
      return;
    }

    // Validate date
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showToast('Please select a valid date.', 'error');
      return;
    }

    const expense = { amountCentavos: centavos, category, date, note };

    try {
      if (idRaw) {
        await store.updateExpense({ ...expense, id: Number(idRaw) });
        showToast('Expense updated ✓', 'success');
      } else {
        await store.addExpense(expense);
        showToast('Expense added ✓', 'success');
      }
      closeExpenseModal();
    } catch (err) {
      console.error(err);
      showToast('Something went wrong. Please try again.', 'error');
    }
  });
}

// ─── expense list ─────────────────────────────────────────────────────────────

function _wireExpenseList() {
  document.getElementById('expense-list')?.addEventListener('click', async (e) => {
    const editBtn   = e.target.closest('.edit-btn');
    const deleteBtn = e.target.closest('.delete-btn');

    if (editBtn) {
      const id      = Number(editBtn.dataset.id);
      const expense = store.state.expenses.find(ex => ex.id === id);
      if (expense) { store.startEditing(expense); openExpenseModal(expense); }
    }

    if (deleteBtn) {
      const id      = Number(deleteBtn.dataset.id);
      const expense = store.state.expenses.find(ex => ex.id === id);
      if (!expense) return;

      const ok = await uiConfirm(
        `Delete this ₱${(expense.amountCentavos / 100).toFixed(2)} ${expense.category} expense?`
      );
      if (ok) { await store.deleteExpense(id); showToast('Expense deleted.', 'info'); }
    }
  });
}

// ─── goal form ────────────────────────────────────────────────────────────────

function _wireGoalForm() {
  document.getElementById('goal-modal-close')?.addEventListener('click',  closeGoalModal);
  document.getElementById('goal-modal-overlay')?.addEventListener('click', closeGoalModal);
  document.getElementById('btn-add-goal')?.addEventListener('click', () => openGoalModal(null));

  document.getElementById('goal-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const name   = document.getElementById('input-goal-name').value.trim();
    const amtRaw = document.getElementById('input-goal-amount').value.trim();
    const date   = document.getElementById('input-goal-date').value;
    const idRaw  = document.getElementById('input-goal-id').value;

    // Validate name
    if (!name) {
      showToast('Please enter a goal name.', 'error');
      document.getElementById('input-goal-name').focus();
      return;
    }

    // Validate amount
    const centavos = parsePesoCentavos(amtRaw);
    if (isNaN(centavos) || centavos <= 0) {
      showToast('Please enter a valid target amount greater than ₱0.', 'error');
      document.getElementById('input-goal-amount').focus();
      return;
    }

    // Validate date — must be in the future
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showToast('Please select a valid target date.', 'error');
      return;
    }

    const goal = { name, targetCentavos: centavos, targetDate: date };

    try {
      if (idRaw) {
        await store.updateGoal({ ...goal, id: Number(idRaw) });
        showToast('Goal updated ✓', 'success');
      } else {
        await store.addGoal(goal);
        showToast('Goal created ✓', 'success');
      }
      closeGoalModal();
    } catch (err) {
      console.error(err);
      showToast('Something went wrong. Please try again.', 'error');
    }
  });
}

// ─── goals list ───────────────────────────────────────────────────────────────

function _wireGoalsList() {
  document.getElementById('goals-list')?.addEventListener('click', async (e) => {
    const editBtn   = e.target.closest('.edit-goal-btn');
    const deleteBtn = e.target.closest('.delete-goal-btn');
    const checkRow  = e.target.closest('.goal-check-row');

    if (editBtn) {
      const id   = Number(editBtn.dataset.id);
      const goal = store.state.goals.find(g => g.id === id);
      if (goal) { store.startEditingGoal(goal); openGoalModal(goal); }
    }

    if (deleteBtn) {
      const id   = Number(deleteBtn.dataset.id);
      const goal = store.state.goals.find(g => g.id === id);
      if (!goal) return;
      const ok = await uiConfirm(`Delete the goal "${goal.name}"?`);
      if (ok) { await store.deleteGoal(id); showToast('Goal deleted.', 'info'); }
    }

    if (checkRow && !editBtn && !deleteBtn) {
      const goalId    = Number(checkRow.dataset.goalId);
      const periodKey = checkRow.dataset.periodKey;
      if (!goalId || !periodKey) return;
      const isNowChecked = await store.toggleCheckin(goalId, periodKey);
      showToast(isNowChecked ? 'Saved ✓ marked!' : 'Unchecked.', isNowChecked ? 'success' : 'info');
    }
  });

  // Also handle keyboard activation on check rows (Enter / Space)
  document.getElementById('goals-list')?.addEventListener('keydown', async (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const checkRow = e.target.closest('.goal-check-row');
    if (!checkRow) return;
    e.preventDefault();
    const goalId    = Number(checkRow.dataset.goalId);
    const periodKey = checkRow.dataset.periodKey;
    if (!goalId || !periodKey) return;
    await store.toggleCheckin(goalId, periodKey);
  });
}

// ─── FAB ──────────────────────────────────────────────────────────────────────

function _wireFAB() {
  document.getElementById('fab-add')?.addEventListener('click',       () => openExpenseModal(null));
  document.getElementById('btn-add-header')?.addEventListener('click', () => openExpenseModal(null));
}

// ─── settings ─────────────────────────────────────────────────────────────────

function _wireSettings() {
  document.getElementById('btn-settings')?.addEventListener('click',   openSettings);
  document.getElementById('settings-close')?.addEventListener('click', closeSettings);
  document.getElementById('settings-overlay')?.addEventListener('click', closeSettings);

  document.getElementById('settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const budgetVal = document.getElementById('settings-budget')?.value.trim();
    const themeVal  = document.getElementById('settings-theme')?.value;

    if (!budgetVal) {
      await store.clearMonthlyBudget();
    } else {
      const cents = parsePesoCentavos(budgetVal);
      if (isNaN(cents) || cents < 0) { showToast('Enter a valid budget amount.', 'error'); return; }
      await store.setMonthlyBudget(cents);
    }

    if (themeVal) await store.setTheme(themeVal);
    closeSettings();
    showToast('Settings saved ✓', 'success');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', async () => {
    try { await exportJSON(); showToast('Backup downloaded ✓', 'success'); }
    catch (err) { console.error(err); showToast('Export failed.', 'error'); }
  });

  document.getElementById('btn-export-csv')?.addEventListener('click', async () => {
    try { await exportCSV(); showToast('CSV downloaded ✓', 'success'); }
    catch (err) { console.error(err); showToast('Export failed.', 'error'); }
  });

  document.getElementById('btn-import-trigger')?.addEventListener('click', () => {
    document.getElementById('import-file-input')?.click();
  });

  document.getElementById('import-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    e.target.value = '';

    const ok = await uiConfirm(
      'Importing will replace ALL existing expenses. This cannot be undone. Continue?'
    );
    if (!ok) return;

    try {
      const { expenses, monthlyBudgetCentavos } = await parseImportFile(file);
      await store.importData(expenses);
      if (monthlyBudgetCentavos !== null) await store.setMonthlyBudget(monthlyBudgetCentavos);
      showToast(`Imported ${expenses.length} expenses ✓`, 'success');
      closeSettings();
    } catch (err) {
      console.error(err);
      showToast(`Import failed: ${err.message}`, 'error');
    }
  });
}

// ─── keyboard shortcuts ───────────────────────────────────────────────────────

function _wireKeyboard() {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeExpenseModal();
      closeGoalModal();
      closeSettings();
    }
    if (e.key === 'n' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) {
      openExpenseModal(null);
    }
  });
}

// ─── service worker ───────────────────────────────────────────────────────────

function _registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        newSW?.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            showToast('Update available — reload to apply.', 'info');
          }
        });
      });
    }).catch(err => console.warn('Service worker registration failed:', err));
  }
}

// ─── start ────────────────────────────────────────────────────────────────────

boot();
