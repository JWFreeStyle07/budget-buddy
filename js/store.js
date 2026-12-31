/**
 * store.js — Application state for Budget Buddy
 *
 * State shape:
 * {
 *   expenses        : Expense[]
 *   periodType      : 'day'|'week'|'month'|'year'
 *   periodAnchor    : Date
 *   monthlyBudget   : number|null      // centavos
 *   theme           : 'light'|'dark'|'auto'
 *   loading         : boolean
 *   editingExpense  : Expense|null
 *   goals           : Goal[]
 *   editingGoal     : Goal|null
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
  goals:          [],
  editingGoal:    null,
  checkins:       {},   // { [goalId]: Set<periodKey> }
};

// ─── subscribers ───────────────────────────────────────────────────────────

const _listeners = new Set();

function _notify() {
  for (const fn of _listeners) fn({ ..._state });
}

// ─── public API ────────────────────────────────────────────────────────────

export const store = {
  get state() { return { ..._state }; },

  subscribe(fn) {
    _listeners.add(fn);
    return () => _listeners.delete(fn);
  },

  // ── initialisation ───────────────────────────────────────────────────────

  async init() {
    await db.init();

    const budget = await db.getSetting('monthlyBudgetCentavos');
    const theme  = await db.getSetting('theme');
    const ptype  = await db.getSetting('periodType');

    if (budget !== undefined) _state.monthlyBudget = budget;
    if (theme  !== undefined) _state.theme         = theme;
    if (ptype  !== undefined) _state.periodType    = ptype;

    _state.loading = false;

    // Load expenses and goals in parallel
    await Promise.all([
      store.loadPeriodExpenses(),
      store.loadGoals(),
    ]);  },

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
    _state.periodAnchor = today();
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

  // ── expense editing ──────────────────────────────────────────────────────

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

  // ── goals CRUD ───────────────────────────────────────────────────────────

  async loadGoals() {
    const goals = await db.getAllGoals();
    goals.sort((a, b) => a.targetDate.localeCompare(b.targetDate));
    _state.goals = goals;

    // Reload all checkins for every goal
    const checkins = {};
    await Promise.all(goals.map(async g => {
      const keys = await db.getCheckinsByGoal(g.id);
      checkins[g.id] = new Set(keys);
    }));
    _state.checkins = checkins;

    _notify();
  },

  async addGoal({ name, targetCentavos, targetDate }) {
    await db.addGoal({ name, targetCentavos, targetDate });
    await store.loadGoals();
  },

  async updateGoal(goal) {
    await db.updateGoal(goal);
    _state.editingGoal = null;
    await store.loadGoals();
  },

  async deleteGoal(id) {
    await db.deleteGoal(id);
    await db.deleteCheckinsByGoal(id);
    // Remove from checkins map
    delete _state.checkins[id];
    await store.loadGoals();
  },

  startEditingGoal(goal) {
    _state.editingGoal = goal;
    _notify();
  },

  cancelEditingGoal() {
    _state.editingGoal = null;
    _notify();
  },

  // ── checkins ─────────────────────────────────────────────────────────────

  async toggleCheckin(goalId, periodKey) {
    const isNowChecked = await db.toggleCheckin(goalId, periodKey);
    // Update in-memory set without a full reload for instant UI feedback
    if (!_state.checkins[goalId]) _state.checkins[goalId] = new Set();
    if (isNowChecked) {
      _state.checkins[goalId].add(periodKey);
    } else {
      _state.checkins[goalId].delete(periodKey);
    }
    _notify();
    return isNowChecked;
  },

  isChecked(goalId, periodKey) {
    return !!(_state.checkins[goalId]?.has(periodKey));
  },
};
