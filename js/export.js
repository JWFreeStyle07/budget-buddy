/**
 * export.js — Data backup and restore for Budget Buddy
 *
 * Supports:
 *   - JSON export  (full backup, importable)
 *   - CSV export   (for spreadsheets)
 *   - JSON import  (restore from backup)
 */

import db from './db.js';
import { formatPeso } from './budget.js';

const APP_VERSION = '1.0.0';

// ─── JSON export ───────────────────────────────────────────────────────────

export async function exportJSON() {
  const expenses = await db.getAllExpenses();
  const budget   = await db.getSetting('monthlyBudgetCentavos');

  const payload = {
    app:       'BudgetBuddy',
    version:   APP_VERSION,
    exportedAt: new Date().toISOString(),
    monthlyBudgetCentavos: budget ?? null,
    expenses,
  };

  const blob     = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const filename = `budgetbuddy-backup-${_dateTag()}.json`;
  _download(blob, filename);
}

// ─── CSV export ────────────────────────────────────────────────────────────

export async function exportCSV() {
  const expenses = await db.getAllExpenses();

  // Sort by date ascending for readability
  expenses.sort((a, b) => a.date.localeCompare(b.date));

  const header = ['Date', 'Category', 'Amount (₱)', 'Note'];
  const rows   = expenses.map(e => [
    e.date,
    e.category,
    (e.amountCentavos / 100).toFixed(2),
    _escapeCsv(e.note || ''),
  ]);

  const csv      = [header, ...rows].map(r => r.join(',')).join('\r\n');
  const blob     = new Blob([csv], { type: 'text/csv' });
  const filename = `budgetbuddy-${_dateTag()}.csv`;
  _download(blob, filename);
}

// ─── JSON import ────────────────────────────────────────────────────────────

/**
 * Parse and validate a JSON backup file.
 * Returns { expenses, monthlyBudgetCentavos } on success, throws on error.
 */
export async function parseImportFile(file) {
  const text = await file.text();
  let payload;

  try {
    payload = JSON.parse(text);
  } catch {
    throw new Error('File is not valid JSON.');
  }

  if (payload.app !== 'BudgetBuddy') {
    throw new Error('This file was not created by Budget Buddy.');
  }

  if (!Array.isArray(payload.expenses)) {
    throw new Error('Backup file is missing the expenses list.');
  }

  // Validate each record — accept it if it has the minimum required fields
  const CATEGORIES = ['Food','Transportation','School','Bills','Shopping','Health','Others'];
  const valid = [];

  for (const r of payload.expenses) {
    if (
      typeof r.amountCentavos === 'number' &&
      typeof r.date           === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(r.date) &&
      CATEGORIES.includes(r.category)
    ) {
      valid.push({
        amountCentavos: Math.round(r.amountCentavos),
        category:       r.category,
        date:           r.date,
        note:           r.note || '',
        createdAt:      r.createdAt || new Date().toISOString(),
      });
    }
  }

  return {
    expenses:              valid,
    monthlyBudgetCentavos: typeof payload.monthlyBudgetCentavos === 'number'
      ? payload.monthlyBudgetCentavos
      : null,
  };
}

// ─── helpers ───────────────────────────────────────────────────────────────

function _dateTag() {
  return new Date().toISOString().slice(0, 10);
}

function _download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a   = document.createElement('a');
  a.href     = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function _escapeCsv(str) {
  if (/[",\r\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}
