/**
 * budget.js — Monthly budget calculations for Budget Buddy
 *
 * The budget is always applied to the calendar month, regardless of which
 * period view is active. This module is intentionally stateless: pass in the
 * numbers, get a result back.
 */

export const BUDGET_WARN_THRESHOLD = 0.80;  // 80 %
export const BUDGET_OVER_THRESHOLD = 1.00;  // 100 %

/**
 * @typedef  {Object} BudgetStatus
 * @property {number}  budgetCentavos   – the monthly budget
 * @property {number}  spentCentavos    – total spent this month
 * @property {number}  remainingCentavos
 * @property {number}  usedFraction     – 0 → 1+ (can exceed 1 when over budget)
 * @property {boolean} isWarning        – spent ≥ 80 %
 * @property {boolean} isOver           – spent ≥ 100 %
 */

/**
 * Compute budget status for the current month.
 *
 * @param {number}   monthlyBudgetCentavos
 * @param {object[]} allMonthExpenses  – expenses[] already filtered to this month
 * @returns {BudgetStatus}
 */
export function computeBudgetStatus(monthlyBudgetCentavos, allMonthExpenses) {
  const spent    = allMonthExpenses.reduce((sum, e) => sum + e.amountCentavos, 0);
  const fraction = monthlyBudgetCentavos > 0 ? spent / monthlyBudgetCentavos : 0;

  return {
    budgetCentavos:    monthlyBudgetCentavos,
    spentCentavos:     spent,
    remainingCentavos: monthlyBudgetCentavos - spent,
    usedFraction:      fraction,
    isWarning:         fraction >= BUDGET_WARN_THRESHOLD,
    isOver:            fraction >= BUDGET_OVER_THRESHOLD,
  };
}

/**
 * Format a centavo amount as ₱X,XXX.XX
 */
export function formatPeso(centavos) {
  const pesos = centavos / 100;
  return '₱' + pesos.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

/**
 * Parse a peso string (possibly with commas) to centavos (integer).
 * Returns NaN if invalid.
 */
export function parsePesoCentavos(str) {
  const cleaned = String(str).replace(/,/g, '').trim();
  const pesos   = parseFloat(cleaned);
  if (isNaN(pesos) || pesos < 0) return NaN;
  // Round to nearest centavo
  return Math.round(pesos * 100);
}
