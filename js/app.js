/**
 * app.js — Entry point for Budget Buddy
 *
 * Responsibilities:
 *   1. Initialise the store (loads IndexedDB + settings)
 *   2. Wire every DOM event listener
 *   3. Subscribe to state changes and call ui.render()
 *   4. Register the service worker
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
  openSettings,
  closeSettings,
  showToast,
  confirm as uiConfirm,
} from './ui.js';

// ─── boot ───────────────────────────────────────────────────────────────────

async function boot() {
  // Show a loading state while IndexedDB opens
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

  // Initial render
  render(store.state);

  // Subscribe to all future state changes
  store.subscribe(render);

  // Wire events
  _wireNav();
  _wireExpenseForm();
  _wireExpenseList();
  _wireSettings();
  _wireFAB();
  _wireKeyboard();

  // Register service worker
  _registerSW();

  // React to OS dark-mode changes when theme is 'auto'
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => {
    if (store.state.theme === 'auto') applyTheme('auto');
  });
}

// ─── period navigation ───────────────────────────────────────────────────────

function _wireNav() {
  // Period type tabs
  document.querySelectorAll('.period-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      store.setPeriodType(btn.dataset.period);
    });
  });

  // Previous / Next
  document.getElementById('period-prev')?.addEventListener('click', () => {
    const { periodType, periodAnchor } = store.state;
    store.setPeriodAnchor(shiftPeriod(periodType, periodAnchor, -1));
  });

  document.getElementById('period-next')?.addEventListener('click', () => {
    const { periodType, periodAnchor } = store.state;
    store.setPeriodAnchor(shiftPeriod(periodType, periodAnchor, +1));
  });
}

// ─── add / edit expense form ─────────────────────────────────────────────────

function _wireExpenseForm() {
  const modal   = document.getElementById('expense-modal');
  const form    = document.getElementById('expense-form');
  const closeBtn = document.getElementById('modal-close');
  const overlay  = document.getElementById('modal-overlay');

  closeBtn?.addEventListener('click',  closeExpenseModal);
  overlay?.addEventListener('click',   closeExpenseModal);

  form?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const amtRaw  = document.getElementById('input-amount').value.trim();
    const cat     = document.getElementById('input-category').value;
    const date    = document.getElementById('input-date').value;
    const note    = document.getElementById('input-note').value.trim();
    const idRaw   = document.getElementById('input-id').value;

    // Validate amount
    const centavos = parsePesoCentavos(amtRaw);
    if (isNaN(centavos) || centavos <= 0) {
      showToast('Please enter a valid amount greater than ₱0.', 'error');
      document.getElementById('input-amount').focus();
      return;
    }

    // Validate date
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      showToast('Please select a valid date.', 'error');
      return;
    }

    const expense = { amountCentavos: centavos, category: cat, date, note };

    try {
      if (idRaw) {
        // Edit
        await store.updateExpense({ ...expense, id: Number(idRaw) });
        showToast('Expense updated ✓', 'success');
      } else {
        // Add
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

// ─── expense list interactions ───────────────────────────────────────────────

function _wireExpenseList() {
  // Event delegation on the list container
  document.getElementById('expense-list')?.addEventListener('click', async (e) => {
    const editBtn   = e.target.closest('.edit-btn');
    const deleteBtn = e.target.closest('.delete-btn');

    if (editBtn) {
      const id      = Number(editBtn.dataset.id);
      const expense = store.state.expenses.find(ex => ex.id === id);
      if (expense) {
        store.startEditing(expense);
        openExpenseModal(expense);
      }
    }

    if (deleteBtn) {
      const id = Number(deleteBtn.dataset.id);
      const expense = store.state.expenses.find(ex => ex.id === id);
      if (!expense) return;

      const ok = await uiConfirm(
        `Delete this ₱${(expense.amountCentavos / 100).toFixed(2)} ${expense.category} expense?`
      );
      if (ok) {
        await store.deleteExpense(id);
        showToast('Expense deleted.', 'info');
      }
    }
  });
}

// ─── FAB (floating add button) ───────────────────────────────────────────────

function _wireFAB() {
  document.getElementById('fab-add')?.addEventListener('click', () => {
    openExpenseModal(null);
  });
  // Also the header "Add" button if present
  document.getElementById('btn-add-header')?.addEventListener('click', () => {
    openExpenseModal(null);
  });
}

// ─── settings panel ──────────────────────────────────────────────────────────

function _wireSettings() {
  document.getElementById('btn-settings')?.addEventListener('click',  openSettings);
  document.getElementById('settings-close')?.addEventListener('click', closeSettings);
  document.getElementById('settings-overlay')?.addEventListener('click', closeSettings);

  // Save settings form
  document.getElementById('settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();

    const budgetVal = document.getElementById('settings-budget')?.value.trim();
    const themeVal  = document.getElementById('settings-theme')?.value;

    // Budget
    if (!budgetVal) {
      await store.clearMonthlyBudget();
    } else {
      const cents = parsePesoCentavos(budgetVal);
      if (isNaN(cents) || cents < 0) {
        showToast('Enter a valid budget amount.', 'error');
        return;
      }
      await store.setMonthlyBudget(cents);
    }

    // Theme
    if (themeVal) await store.setTheme(themeVal);

    closeSettings();
    showToast('Settings saved ✓', 'success');
  });

  // Export JSON
  document.getElementById('btn-export-json')?.addEventListener('click', async () => {
    try {
      await exportJSON();
      showToast('Backup downloaded ✓', 'success');
    } catch (err) {
      console.error(err);
      showToast('Export failed.', 'error');
    }
  });

  // Export CSV
  document.getElementById('btn-export-csv')?.addEventListener('click', async () => {
    try {
      await exportCSV();
      showToast('CSV downloaded ✓', 'success');
    } catch (err) {
      console.error(err);
      showToast('Export failed.', 'error');
    }
  });

  // Import JSON
  document.getElementById('btn-import-trigger')?.addEventListener('click', () => {
    document.getElementById('import-file-input')?.click();
  });

  document.getElementById('import-file-input')?.addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;

    // Reset so the same file can be re-selected
    e.target.value = '';

    const ok = await uiConfirm(
      'Importing will replace ALL existing expenses. This cannot be undone. Continue?'
    );
    if (!ok) return;

    try {
      const { expenses, monthlyBudgetCentavos } = await parseImportFile(file);
      await store.importData(expenses);
      if (monthlyBudgetCentavos !== null) {
        await store.setMonthlyBudget(monthlyBudgetCentavos);
      }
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
      closeSettings();
    }
    // 'n' opens new expense (when no input is focused)
    if (e.key === 'n' && !['INPUT','TEXTAREA','SELECT'].includes(document.activeElement.tagName)) {
      openExpenseModal(null);
    }
  });
}

// ─── service worker ───────────────────────────────────────────────────────────

function _registerSW() {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('./sw.js').then(reg => {
      // Listen for a new SW waiting to activate
      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        newSW?.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            showToast('Update available — reload to apply.', 'info');
          }
        });
      });
    }).catch(err => {
      console.warn('Service worker registration failed:', err);
    });
  }
}

// ─── start ────────────────────────────────────────────────────────────────────

boot();
