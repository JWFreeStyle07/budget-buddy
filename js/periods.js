/**
 * periods.js — Date and period utilities for Budget Buddy
 *
 * All date arithmetic uses local time (device clock), never UTC,
 * so entries always land on the correct calendar day for the user.
 *
 * A "period cursor" is a plain object: { type: 'day'|'week'|'month'|'year', anchor: Date }
 * where `anchor` is any date within the period (we normalise to the period start internally).
 */

// ─── formatting helpers ────────────────────────────────────────────────────

/**
 * Format a Date as YYYY-MM-DD using local time.
 */
export function toDateString(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Parse a YYYY-MM-DD string into a local midnight Date.
 * Avoids the UTC-midnight problem of `new Date('YYYY-MM-DD')`.
 */
export function fromDateString(str) {
  const [y, m, d] = str.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Today as a local midnight Date. */
export function today() {
  const n = new Date();
  return new Date(n.getFullYear(), n.getMonth(), n.getDate());
}

/** Today as a YYYY-MM-DD string. */
export function todayString() {
  return toDateString(today());
}

// ─── period start / end ────────────────────────────────────────────────────

/**
 * Given a period type and an anchor date, return { start, end } as Date objects
 * (both at local midnight of the first/last day of the period).
 */
export function periodBounds(type, anchor) {
  const a = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());

  switch (type) {
    case 'day': {
      return { start: a, end: a };
    }

    case 'week': {
      // Week starts on Monday (ISO-like)
      const dow   = a.getDay(); // 0 = Sunday
      const diff  = (dow === 0) ? -6 : 1 - dow; // days back to Monday
      const start = new Date(a);
      start.setDate(a.getDate() + diff);
      const end   = new Date(start);
      end.setDate(start.getDate() + 6);
      return { start, end };
    }

    case 'month': {
      const start = new Date(a.getFullYear(), a.getMonth(), 1);
      const end   = new Date(a.getFullYear(), a.getMonth() + 1, 0);
      return { start, end };
    }

    case 'year': {
      const start = new Date(a.getFullYear(), 0, 1);
      const end   = new Date(a.getFullYear(), 11, 31);
      return { start, end };
    }

    default:
      throw new Error(`Unknown period type: ${type}`);
  }
}

// ─── navigation ────────────────────────────────────────────────────────────

/**
 * Advance a cursor by `delta` periods (+1 = next, -1 = previous).
 * Returns a new anchor Date.
 */
export function shiftPeriod(type, anchor, delta) {
  const a = new Date(anchor.getFullYear(), anchor.getMonth(), anchor.getDate());

  switch (type) {
    case 'day': {
      a.setDate(a.getDate() + delta);
      return a;
    }
    case 'week': {
      a.setDate(a.getDate() + delta * 7);
      return a;
    }
    case 'month': {
      a.setMonth(a.getMonth() + delta);
      return a;
    }
    case 'year': {
      a.setFullYear(a.getFullYear() + delta);
      return a;
    }
    default:
      return a;
  }
}

// ─── label formatting ──────────────────────────────────────────────────────

const MONTHS = [
  'January','February','March','April','May','June',
  'July','August','September','October','November','December',
];

const SHORT_MONTHS = [
  'Jan','Feb','Mar','Apr','May','Jun',
  'Jul','Aug','Sep','Oct','Nov','Dec',
];

const DAYS = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];

/**
 * Return a human-readable label for the period, e.g.
 *   day   → "Today" / "Yesterday" / "Mon, Jun 3"
 *   week  → "Jun 2 – Jun 8, 2025"
 *   month → "June 2025"
 *   year  → "2025"
 */
export function periodLabel(type, anchor) {
  const { start, end } = periodBounds(type, anchor);
  const t = today();

  switch (type) {
    case 'day': {
      const diff = Math.round((start - t) / 86400000);
      if (diff === 0)  return 'Today';
      if (diff === -1) return 'Yesterday';
      if (diff === 1)  return 'Tomorrow';
      return `${DAYS[start.getDay()].slice(0, 3)}, ${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
    }

    case 'week': {
      const sy = start.getFullYear(), ey = end.getFullYear();
      const sl = `${SHORT_MONTHS[start.getMonth()]} ${start.getDate()}`;
      const el = `${SHORT_MONTHS[end.getMonth()]} ${end.getDate()}`;
      const yr = sy === ey ? `, ${sy}` : ` ${sy} – ${el} ${ey}`;
      return sy === ey ? `${sl} – ${el}${yr}` : `${sl} ${sy} – ${el} ${ey}`;
    }

    case 'month': {
      return `${MONTHS[start.getMonth()]} ${start.getFullYear()}`;
    }

    case 'year': {
      return `${start.getFullYear()}`;
    }

    default:
      return '';
  }
}

// ─── "is current period?" ──────────────────────────────────────────────────

/**
 * Returns true when the period containing `anchor` also contains today.
 */
export function isCurrentPeriod(type, anchor) {
  const { start, end } = periodBounds(type, anchor);
  const t = today();
  return t >= start && t <= end;
}
