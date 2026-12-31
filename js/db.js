/**
 * db.js — IndexedDB wrapper for Budget Buddy
 *
 * Schema v2
 *   expenses  : { id (auto), amountCentavos, category, date (YYYY-MM-DD), note, createdAt }
 *   settings  : key-value store  (e.g. monthlyBudgetCentavos, theme)
 *   goals     : { id (auto), name, targetCentavos, targetDate (YYYY-MM-DD), createdAt }
 *
 * All public functions return Promises so callers can await them.
 * The module exposes a single `db` object; call db.init() once at startup.
 */

const DB_NAME    = 'BudgetBuddyDB';
const DB_VERSION = 2;          // ← bumped from 1 to 2 to add goals store

const STORE_EXPENSES = 'expenses';
const STORE_SETTINGS = 'settings';
const STORE_GOALS    = 'goals';

let _db = null;

// ─── open / upgrade ────────────────────────────────────────────────────────

function init() {
  return new Promise((resolve, reject) => {
    if (_db) { resolve(_db); return; }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db      = e.target.result;
      const oldVer  = e.oldVersion;

      // v1 stores (create on fresh install or first upgrade)
      if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
        const store = db.createObjectStore(STORE_EXPENSES, {
          keyPath: 'id',
          autoIncrement: true,
        });
        store.createIndex('date',     'date',     { unique: false });
        store.createIndex('category', 'category', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }

      // v2 — goals store (added in this version)
      if (oldVer < 2 && !db.objectStoreNames.contains(STORE_GOALS)) {
        db.createObjectStore(STORE_GOALS, {
          keyPath: 'id',
          autoIncrement: true,
        });
      }
    };

    req.onsuccess = (e) => {
      _db = e.target.result;

      _db.onversionchange = () => {
        _db.close();
        _db = null;
      };

      resolve(_db);
    };

    req.onerror = () => reject(req.error);
  });
}

// ─── generic helpers ───────────────────────────────────────────────────────

function _tx(storeName, mode = 'readonly') {
  return _db.transaction(storeName, mode).objectStore(storeName);
}

function _wrap(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

// ─── expenses ──────────────────────────────────────────────────────────────

function addExpense(expense) {
  const record = { ...expense, createdAt: new Date().toISOString() };
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').add(record));
}

function updateExpense(expense) {
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').put(expense));
}

function deleteExpense(id) {
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').delete(id));
}

function getExpense(id) {
  return _wrap(_tx(STORE_EXPENSES).get(id));
}

function getExpensesByDateRange(startDate, endDate) {
  return new Promise((resolve, reject) => {
    const range = IDBKeyRange.bound(startDate, endDate);
    const index = _tx(STORE_EXPENSES).index('date');
    const req   = index.getAll(range);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

function getAllExpenses() {
  return _wrap(_tx(STORE_EXPENSES).getAll());
}

function replaceAllExpenses(records) {
  return new Promise((resolve, reject) => {
    const tx    = _db.transaction(STORE_EXPENSES, 'readwrite');
    const store = tx.objectStore(STORE_EXPENSES);

    store.clear();

    let count = 0;
    for (const r of records) {
      const { id: _id, ...rest } = r;
      store.add({ ...rest, createdAt: rest.createdAt || new Date().toISOString() });
      count++;
    }

    tx.oncomplete = () => resolve(count);
    tx.onerror    = () => reject(tx.error);
  });
}

// ─── settings ──────────────────────────────────────────────────────────────

function getSetting(key) {
  return _wrap(_tx(STORE_SETTINGS).get(key)).then(r => r ? r.value : undefined);
}

function setSetting(key, value) {
  return _wrap(_tx(STORE_SETTINGS, 'readwrite').put({ key, value }));
}

// ─── goals ─────────────────────────────────────────────────────────────────

/**
 * Add a new savings goal.
 * @param {{ name:string, targetCentavos:number, targetDate:string }} goal
 * @returns {Promise<number>} the new id
 */
function addGoal(goal) {
  const record = { ...goal, createdAt: new Date().toISOString() };
  return _wrap(_tx(STORE_GOALS, 'readwrite').add(record));
}

/**
 * Update a goal (must include id).
 */
function updateGoal(goal) {
  return _wrap(_tx(STORE_GOALS, 'readwrite').put(goal));
}

/**
 * Delete a goal by id.
 */
function deleteGoal(id) {
  return _wrap(_tx(STORE_GOALS, 'readwrite').delete(id));
}

/**
 * Get all goals.
 */
function getAllGoals() {
  return _wrap(_tx(STORE_GOALS).getAll());
}

// ─── public API ────────────────────────────────────────────────────────────

const db = {
  init,
  // expenses
  addExpense,
  updateExpense,
  deleteExpense,
  getExpense,
  getExpensesByDateRange,
  getAllExpenses,
  replaceAllExpenses,
  // settings
  getSetting,
  setSetting,
  // goals
  addGoal,
  updateGoal,
  deleteGoal,
  getAllGoals,
};

export default db;
