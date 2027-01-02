const SIGNIFICANT_DIGITS = 15; // a double holds no more, so 0.1 + 0.2 gives 0.3
const ROUNDING_ERROR_FRACTION = 2 ** -50; // of the numbers in a sum

/**
 * Number with its floating-point error rounded off.
 *
 * @param number - Number to round.
 * @returns Closest number with 15 significant digits.
 */
export function roundOff(number: number): number {
    return Number(number.toPrecision(SIGNIFICANT_DIGITS));
}

/**
 * Sum of two numbers.
 *
 * @param left - First number.
 * @param right - Second number.
 * @returns Sum, 0 when only a floating-point error is left. 0.1 + 0.2 - 0.3 is then 0, and not 5.6e-17.
 */
export function add(left: number, right: number): number {
    const sum = left + right;
    const errorMax = Math.max(Math.abs(left), Math.abs(right)) * ROUNDING_ERROR_FRACTION;
    return Math.abs(sum) < errorMax ? 0 : sum;
}

/**
 * Sum of many numbers.
 *
 * @param numbers - Numbers to add up.
 * @returns Sum, 0 for no numbers and when only a floating-point error is left.
 */
export function addAll(numbers: readonly number[]): number {
    // Kahan-Babuska-Neumaier sum, https://en.wikipedia.org/wiki/Kahan_summation_algorithm. A plain sum drifts in a long list
    let sum = 0;
    let lostPart = 0;
    let magnitude = 0;
    for (const number of numbers) {
        const nextSum = sum + number;
        const isSumLarger = Math.abs(sum) >= Math.abs(number);
        lostPart += isSumLarger ? sum - nextSum + number : number - nextSum + sum;
        sum = nextSum;
        magnitude += Math.abs(number);
    }
    const total = sum + lostPart;
    return Math.abs(total) < magnitude * ROUNDING_ERROR_FRACTION ? 0 : total;
}
