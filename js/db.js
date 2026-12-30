/**
 * db.js — IndexedDB wrapper for Budget Buddy
 *
 * Schema
 *   expenses  : { id (auto), amountCentavos, category, date (YYYY-MM-DD), note, createdAt }
 *   settings  : key-value store  (e.g. monthlyBudgetCentavos, theme)
 *
 * All public functions return Promises so callers can await them.
 * The module exposes a single `db` object; call db.init() once at startup.
 */

const DB_NAME    = 'BudgetBuddyDB';
const DB_VERSION = 1;

const STORE_EXPENSES = 'expenses';
const STORE_SETTINGS = 'settings';

let _db = null;

// ─── open / upgrade ────────────────────────────────────────────────────────

function init() {
  return new Promise((resolve, reject) => {
    if (_db) { resolve(_db); return; }

    const req = indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = (e) => {
      const db = e.target.result;

      if (!db.objectStoreNames.contains(STORE_EXPENSES)) {
        const store = db.createObjectStore(STORE_EXPENSES, {
          keyPath: 'id',
          autoIncrement: true,
        });
        // Index on date string so range queries are fast
        store.createIndex('date', 'date', { unique: false });
        store.createIndex('category', 'category', { unique: false });
      }

      if (!db.objectStoreNames.contains(STORE_SETTINGS)) {
        db.createObjectStore(STORE_SETTINGS, { keyPath: 'key' });
      }
    };

    req.onsuccess = (e) => {
      _db = e.target.result;

      // Handle external version-change (e.g. another tab upgrades)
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

/**
 * Add a new expense.
 * @param {{ amountCentavos:number, category:string, date:string, note:string }} expense
 * @returns {Promise<number>} the new id
 */
function addExpense(expense) {
  const record = {
    ...expense,
    createdAt: new Date().toISOString(),
  };
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').add(record));
}

/**
 * Update an existing expense (must include id).
 */
function updateExpense(expense) {
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').put(expense));
}

/**
 * Delete an expense by id.
 */
function deleteExpense(id) {
  return _wrap(_tx(STORE_EXPENSES, 'readwrite').delete(id));
}

/**
 * Get a single expense by id.
 */
function getExpense(id) {
  return _wrap(_tx(STORE_EXPENSES).get(id));
}

/**
 * Get all expenses whose date string falls within [startDate, endDate] (inclusive).
 * Both params are YYYY-MM-DD strings.
 */
function getExpensesByDateRange(startDate, endDate) {
  return new Promise((resolve, reject) => {
    const range  = IDBKeyRange.bound(startDate, endDate);
    const index  = _tx(STORE_EXPENSES).index('date');
    const req    = index.getAll(range);
    req.onsuccess = () => resolve(req.result);
    req.onerror   = () => reject(req.error);
  });
}

/**
 * Get every expense (for export).
 */
function getAllExpenses() {
  return _wrap(_tx(STORE_EXPENSES).getAll());
}

/**
 * Replace the entire expenses store (used during import).
 * Returns the count of records written.
 */
function replaceAllExpenses(records) {
  return new Promise((resolve, reject) => {
    const tx    = _db.transaction(STORE_EXPENSES, 'readwrite');
    const store = tx.objectStore(STORE_EXPENSES);

    store.clear();

    let count = 0;
    for (const r of records) {
      // Strip the id so IDB auto-assigns a fresh one, preventing collisions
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

// ─── public API ────────────────────────────────────────────────────────────

const db = {
  init,
  addExpense,
  updateExpense,
  deleteExpense,
  getExpense,
  getExpensesByDateRange,
  getAllExpenses,
  replaceAllExpenses,
  getSetting,
  setSetting,
};

export default db;
