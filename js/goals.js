/**
 * goals.js — Savings goal calculations for Budget Buddy
 *
 * Pure functions — no DOM, no DB calls.
 * Pass in numbers, get computed schedules back.
 */

import { toDateString } from './periods.js';

/**
 * Count the number of whole days between two local-midnight Dates (inclusive of start, exclusive of end).
 * Returns 0 when target is today or in the past.
 */
export function daysUntil(targetDateStr) {
  const now    = _localMidnight(new Date());
  const target = _parseDateStr(targetDateStr);
  const ms     = target - now;
  return Math.max(0, Math.floor(ms / 86400000));
}

/**
 * Given a target amount (centavos) and a target date string (YYYY-MM-DD),
 * return how much to save per day, week, and month (all in centavos, rounded up to whole centavos).
 *
 * @param {number} targetCentavos
 * @param {string} targetDateStr   YYYY-MM-DD
 * @returns {{ daily:number, weekly:number, monthly:number, daysLeft:number, isReached:boolean }}
 */
export function computeSavingsSchedule(targetCentavos, targetDateStr) {
  const days = daysUntil(targetDateStr);

  if (days <= 0) {
    return { daily: 0, weekly: 0, monthly: 0, daysLeft: 0, isReached: true };
  }

  // Round up so you always reach the goal — never under-save
  const daily   = Math.ceil(targetCentavos / days);
  const weekly  = Math.ceil(targetCentavos / (days / 7));
  const monthly = Math.ceil(targetCentavos / (days / 30.4375)); // avg days/month

  return { daily, weekly, monthly, daysLeft: days, isReached: false };
}

/**
 * Human-readable time-left string, e.g. "1 year 3 months", "45 days", "Today".
 */
export function timeLeftLabel(targetDateStr) {
  const days = daysUntil(targetDateStr);
  if (days === 0) return 'Target date reached';
  if (days < 7)   return `${days} day${days === 1 ? '' : 's'} left`;

  const weeks  = Math.floor(days / 7);
  const months = Math.floor(days / 30.4375);
  const years  = Math.floor(days / 365.25);

  if (years >= 1) {
    const rem = months - years * 12;
    return rem > 0
      ? `${years} yr ${rem} mo left`
      : `${years} yr left`;
  }
  if (months >= 1) {
    const remDays = days - Math.floor(months * 30.4375);
    return remDays > 6
      ? `${months} mo ${Math.floor(remDays/7)} wk left`
      : `${months} mo left`;
  }
  return `${weeks} wk left`;
}

/**
 * Progress fraction (0–1+) of a goal given how much has been saved so far.
 * We don't track actual savings contributions — the user just sets the goal.
 * This is intentionally left as a hook for a future "mark contribution" feature.
 * For now we return 0 (no contributions tracked yet).
 */
export function goalProgress(_goal) {
  return 0;
}

// ─── private ───────────────────────────────────────────────────────────────

function _localMidnight(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function _parseDateStr(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}
