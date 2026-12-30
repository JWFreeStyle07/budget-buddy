/**
 * store.js — Application state for Budget Buddy
 *
 * This is a simple reactive store. Components call store.subscribe() to get
 * notified when state changes, then read store.state to build the UI.
 *
 * State shape:
 * {
 *   expenses        : Expense[]        // all expenses for the current view period
 *   periodType      : 'day'|'week'|'month'|'year'
 *   periodAnchor    : Date             // any date within the current period
 *   monthlyBudget   : number|null      // centavos; null = not set
 *   theme           : 'light'|'dark'|'auto'
 *   loading         : boolean
 *   editingExpense  : Expense|null     // expense currently being edited
 * }
 */

import db      from './db.js';
import { periodBounds, toDateString, today } from './periods.js';

// ─── initial state ─────────────────────────────────────────────────────────

const _state = {
  expenses:       [],
  periodType:     'month',
  periodAnchor:   today(),
  monthlyBudget:  null,
  theme:          'auto',
  loading:        true,
  editingExpense: null,
};

// ─── subscribers ───────────────────────────────────────────────────────────

const _listeners = new Set();

function _notify() {
  for (const fn of _listeners) fn({ ..._state });
}

// ─── public API ────────────────────────────────────────────────────────────

export const store = {
  // Read-only snapshot of current state
  get state() { return { ..._state }; },

  /**
   * Register a callback that fires whenever state changes.
   * Returns an unsubscribe function.
   */
  subscribe(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  },

  // ── initialisation ───────────────────────────────────────────────────────

  async init() {
    await db.init();

    // Load persisted settings
    const budget = await db.getSetting('monthlyBudgetCentavos');
    const theme  = await db.getSetting('theme');
    const ptype  = await db.getSetting('periodType');

    if (budget !== undefined) _state.monthlyBudget = budget;
    if (theme  !== undefined) _state.theme         = theme;
    if (ptype  !== undefined) _state.periodType    = ptype;

    _state.loading = false;

    await store.loadPeriodExpenses();
  },

  // ── expense CRUD ─────────────────────────────────────────────────────────

  async addExpense({ amountCentavos, category, date, note }) {
    await db.addExpense({ amountCentavos, category, date, note });
    await store.loadPeriodExpenses();
  },

  async updateExpense(expense) {
    await db.updateExpense(expense);
    _state.editingExpense = null;
    await store.loadPeriodExpenses();
  },

  async deleteExpense(id) {
    await db.deleteExpense(id);
    await store.loadPeriodExpenses();
  },

  // ── period navigation ────────────────────────────────────────────────────

  async setPeriodType(type) {
    _state.periodType   = type;
    _state.periodAnchor = today(); // reset to current period
    await db.setSetting('periodType', type);
    await store.loadPeriodExpenses();
  },

  async setPeriodAnchor(date) {
    _state.periodAnchor = date;
    await store.loadPeriodExpenses();
  },

  async loadPeriodExpenses() {
    const { start, end } = periodBounds(_state.periodType, _state.periodAnchor);
    const expenses = await db.getExpensesByDateRange(
      toDateString(start),
      toDateString(end),
    );
    // Sort most-recent first
    expenses.sort((a, b) => {
      if (b.date !== a.date) return b.date.localeCompare(a.date);
      return new Date(b.createdAt) - new Date(a.createdAt);
    });
    _state.expenses = expenses;
    _notify();
  },

  // ── budget ───────────────────────────────────────────────────────────────

  async setMonthlyBudget(centavos) {
    _state.monthlyBudget = centavos;
    await db.setSetting('monthlyBudgetCentavos', centavos);
    _notify();
  },

  async clearMonthlyBudget() {
    _state.monthlyBudget = null;
    await db.setSetting('monthlyBudgetCentavos', null);
    _notify();
  },

  // ── theme ────────────────────────────────────────────────────────────────

  async setTheme(theme) {
    _state.theme = theme;
    await db.setSetting('theme', theme);
    _notify();
  },

  // ── editing ──────────────────────────────────────────────────────────────

  startEditing(expense) {
    _state.editingExpense = expense;
    _notify();
  },

  cancelEditing() {
    _state.editingExpense = null;
    _notify();
  },

  // ── data import ──────────────────────────────────────────────────────────

  async importData(records) {
    await db.replaceAllExpenses(records);
    await store.loadPeriodExpenses();
  },
};
