/**
 * db.js — IndexedDB wrapper for Budget Buddy
 *
 * Schema v3
 *   expenses  : { id (auto), amountCentavos, category, date (YYYY-MM-DD), note, createdAt }
 *   settings  : key-value store
 *   goals     : { id (auto), name, targetCentavos, targetDate (YYYY-MM-DD), createdAt }
 *   checkins  : { id (auto), goalId, periodKey (e.g. "2025-06-30|day"), checkedAt }
 */

const DB_NAME    = 'BudgetBuddyDB';
const DB_VERSION = 3;          // bumped from 2 → 3 for checkins store

const STORE_EXPENSES = 'expenses';
const STORE_SETTINGS = 'settings';
const STORE_GOALS    = 'goals';
const STORE_CHECKINS = 'checkins';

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

      // v3 — checkins store
      if (oldVer < 3 && !db.objectStoreNames.contains(STORE_CHECKINS)) {
        const ci = db.createObjectStore(STORE_CHECKINS, {
          keyPath: 'id',
          autoIncrement: true,
        });
        // Index on goalId so we can fetch all checkins for a goal quickly
        ci.createIndex('goalId',    'goalId',    { unique: false });
        // Index on periodKey for fast single-period lookups
        ci.createIndex('periodKey', 'periodKey', { unique: false });
        // Compound: goalId + periodKey should be unique (one check per period per goal)
        ci.createIndex('goal_period', ['goalId', 'periodKey'], { unique: true });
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

// ─── checkins ──────────────────────────────────────────────────────────────

/**
 * periodKey format: "YYYY-MM-DD|day"  / "YYYY-Www|week" / "YYYY-MM|month"
 * This uniquely identifies one savings period for one goal.
 */

/**
 * Toggle a check-in: add it if absent, remove it if present.
 * Returns true if it is now checked, false if unchecked.
 */
function toggleCheckin(goalId, periodKey) {
  return new Promise((resolve, reject) => {
    const tx    = _db.transaction(STORE_CHECKINS, 'readwrite');
    const store = tx.objectStore(STORE_CHECKINS);
    const index = store.index('goal_period');
    const req   = index.get([goalId, periodKey]);

    req.onsuccess = () => {
      if (req.result) {
        // Already checked — remove it
        store.delete(req.result.id);
        tx.oncomplete = () => resolve(false);
      } else {
        // Not checked — add it
        store.add({ goalId, periodKey, checkedAt: new Date().toISOString() });
        tx.oncomplete = () => resolve(true);
      }
    };
    req.onerror = () => reject(req.error);
    tx.onerror  = () => reject(tx.error);
  });
}

/**
 * Get all checked periodKeys for a given goalId.
 */
function getCheckinsByGoal(goalId) {
  return new Promise((resolve, reject) => {
    const index = _tx(STORE_CHECKINS).index('goalId');
    const req   = index.getAll(IDBKeyRange.only(goalId));
    req.onsuccess = () => resolve(req.result.map(r => r.periodKey));
    req.onerror   = () => reject(req.error);
  });
}

/**
 * Get ALL checkins (for export/import).
 */
function getAllCheckins() {
  return _wrap(_tx(STORE_CHECKINS).getAll());
}

/**
 * Delete all checkins for a goal (called when goal is deleted).
 */
function deleteCheckinsByGoal(goalId) {
  return new Promise((resolve, reject) => {
    const tx    = _db.transaction(STORE_CHECKINS, 'readwrite');
    const store = tx.objectStore(STORE_CHECKINS);
    const index = store.index('goalId');
    const req   = index.getAll(IDBKeyRange.only(goalId));
    req.onsuccess = () => {
      for (const r of req.result) store.delete(r.id);
      tx.oncomplete = () => resolve();
    };
    req.onerror = () => reject(req.error);
    tx.onerror  = () => reject(tx.error);
  });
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
  // checkins
  toggleCheckin,
  getCheckinsByGoal,
  getAllCheckins,
  deleteCheckinsByGoal,
};

export default db;
