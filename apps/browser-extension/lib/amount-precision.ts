/** Significant digits an amount below one unit keeps, so tiny prices never read as zero. */
const MIN_SIGNIFICANT_DIGITS = 2;

/** Widest fraction an amount may take; anything smaller is far below any real price. */
export const MAX_AMOUNT_FRACTION_DIGITS = 20;

/**
 * Widens a currency's usual fraction digits for an amount below one unit until two significant
 * digits show, as in 0.0038 instead of 0.00. Amounts of one unit or more keep the usual digits.
 */
export function getSignificantFractionDigits(
  value: number,
  minimumFractionDigits: number,
): number {
  const magnitude = Math.abs(value);
  if (magnitude === 0 || magnitude >= 1) {
    return minimumFractionDigits;
  }
  // 0.0038 has its leading digit at the third decimal place.
  const leadingDigitPlace = -Math.floor(Math.log10(magnitude));
  return Math.min(
    MAX_AMOUNT_FRACTION_DIGITS,
    Math.max(minimumFractionDigits, leadingDigitPlace + MIN_SIGNIFICANT_DIGITS - 1),
  );
}
