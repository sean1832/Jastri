const SIGNIFICANT_DIGITS = 15; // a double holds no more, so 0.1 + 0.2 gives 0.3

/**
 * Number with its floating-point error rounded off.
 *
 * @param number - Number to round.
 * @returns Closest number with 15 significant digits.
 */
export function roundOff(number: number): number {
    return Number(number.toPrecision(SIGNIFICANT_DIGITS));
}
