/**
 * goals.js — Savings goal calculations and checklist helpers for Budget Buddy
 */

/**
 * Count whole days from today (local midnight) to a target date.
 * Returns 0 when target is today or in the past.
 */
export function daysUntil(targetDateStr) {
  const now    = _localMidnight(new Date());
  const target = _parseDateStr(targetDateStr);
  const ms     = target - now;
  return Math.max(0, Math.floor(ms / 86400000));
}

/**
 * Compute how much to save per day, week, and month to reach the goal in time.
 * All returned amounts are in centavos, rounded up.
 *
 * @returns {{ daily, weekly, monthly, daysLeft, isReached }}
 */
export function computeSavingsSchedule(targetCentavos, targetDateStr) {
  const days = daysUntil(targetDateStr);

  if (days <= 0) {
    return { daily: 0, weekly: 0, monthly: 0, daysLeft: 0, isReached: true };
  }

  return {
    daily:     Math.ceil(targetCentavos / days),
    weekly:    Math.ceil(targetCentavos / (days / 7)),
    monthly:   Math.ceil(targetCentavos / (days / 30.4375)),
    daysLeft:  days,
    isReached: false,
  };
}

/**
 * Human-readable time-remaining label.
 */
export function timeLeftLabel(targetDateStr) {
  const days = daysUntil(targetDateStr);
  if (days === 0) return 'Target date reached';
  if (days < 7)   return `${days} day${days === 1 ? '' : 's'} left`;

  const months = Math.floor(days / 30.4375);
  const years  = Math.floor(days / 365.25);
  const weeks  = Math.floor(days / 7);

  if (years >= 1) {
    const rem = months - years * 12;
    return rem > 0 ? `${years} yr ${rem} mo left` : `${years} yr left`;
  }
  if (months >= 1) {
    const remDays = days - Math.floor(months * 30.4375);
    return remDays > 6
      ? `${months} mo ${Math.floor(remDays / 7)} wk left`
      : `${months} mo left`;
  }
  return `${weeks} wk left`;
}

// ─── Period key helpers ─────────────────────────────────────────────────────
// A period key is a stable string that uniquely identifies one savings
// period (day / week / month) so we can store check-ins against it.

/**
 * Build a period key for TODAY for the given frequency.
 *   day   → "2025-06-30|day"
 *   week  → "2025-W26|week"   (ISO week number)
 *   month → "2025-06|month"
 */
export function currentPeriodKey(frequency) {
  const d = new Date();
  switch (frequency) {
    case 'day':
      return `${_pad4(d.getFullYear())}-${_pad2(d.getMonth()+1)}-${_pad2(d.getDate())}|day`;
    case 'week': {
      const w = _isoWeek(d);
      return `${w.year}-W${_pad2(w.week)}|week`;
    }
    case 'month':
      return `${_pad4(d.getFullYear())}-${_pad2(d.getMonth()+1)}|month`;
    default:
      return '';
  }
}

/**
 * Build an array of period keys covering every period from the goal's
 * creation date up to today, for the given frequency.
 * We show the most recent 8 periods (enough for one week of days,
 * two months of weeks, or 8 months).
 */
export function recentPeriodKeys(frequency, createdAt, limit = 8) {
  const keys   = [];
  const now    = new Date();
  const created = new Date(createdAt || now);

  if (frequency === 'day') {
    for (let i = 0; i < limit; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      if (d < _localMidnight(created)) break;
      const key = `${_pad4(d.getFullYear())}-${_pad2(d.getMonth()+1)}-${_pad2(d.getDate())}|day`;
      keys.push({ key, label: _dayLabel(d, now) });
    }
  } else if (frequency === 'week') {
    for (let i = 0; i < limit; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i * 7);
      if (d < _localMidnight(created)) break;
      const w   = _isoWeek(d);
      const key = `${w.year}-W${_pad2(w.week)}|week`;
      // Week start (Monday)
      const mon = _mondayOf(d);
      const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
      keys.push({ key, label: _weekLabel(mon, sun, now) });
    }
  } else if (frequency === 'month') {
    for (let i = 0; i < limit; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      if (d < new Date(created.getFullYear(), created.getMonth(), 1)) break;
      const key = `${_pad4(d.getFullYear())}-${_pad2(d.getMonth()+1)}|month`;
      keys.push({ key, label: _monthLabel(d, now) });
    }
  }

  return keys; // most-recent first
}

// ─── private ───────────────────────────────────────────────────────────────

function _localMidnight(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

function _parseDateStr(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function _pad2(n) { return String(n).padStart(2, '0'); }
function _pad4(n) { return String(n).padStart(4, '0'); }

function _isoWeek(date) {
  // ISO 8601 week: week containing Thursday
  const d   = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return {
    year: d.getUTCFullYear(),
    week: Math.ceil((((d - yearStart) / 86400000) + 1) / 7),
  };
}

function _mondayOf(date) {
  const d   = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  const dow = d.getDay() || 7; // 1=Mon…7=Sun
  d.setDate(d.getDate() - (dow - 1));
  return d;
}

const SHORT_MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const MONTHS_FULL  = ['January','February','March','April','May','June','July','August','September','October','November','December'];

function _dayLabel(d, now) {
  const diff = Math.round((_localMidnight(now) - _localMidnight(d)) / 86400000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

function _weekLabel(mon, sun, now) {
  const thisMonday = _mondayOf(now);
  const diff = Math.round((_localMidnight(thisMonday) - _localMidnight(mon)) / 86400000);
  if (diff === 0) return 'This week';
  if (diff === 7) return 'Last week';
  return `${SHORT_MONTHS[mon.getMonth()]} ${mon.getDate()} – ${SHORT_MONTHS[sun.getMonth()]} ${sun.getDate()}`;
}

function _monthLabel(d, now) {
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return 'This month';
  const prev = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  if (d.getFullYear() === prev.getFullYear() && d.getMonth() === prev.getMonth()) return 'Last month';
  return `${MONTHS_FULL[d.getMonth()]} ${d.getFullYear()}`;
}
