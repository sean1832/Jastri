import type { Shape } from "./shape";
import type { JsonValue } from "./value";

/** What is wrong with a value. */
export interface Problem {
    /** One sentence for the user. */
    readonly message: string;
    /** Closest number without the problem, as written in the schema file. */
    readonly nearestNumber: string;
}

/**
 * Problem of a number outside its limits.
 *
 * @param value - Value to check.
 * @param shape - Settings of its place, undefined inside a list.
 * @param label - Name of the value, for the message.
 * @returns Problem, null for a number within its limits and for any other value. Null too when no number fits.
 */
export function checkLimits(value: JsonValue, shape: Shape | undefined, label: string): Problem | null {
    const { minimum, maximum } = shape ?? {};
    if (value.kind !== "number") {
        return null;
    }
    const number = Number(value.text);
    const isBelow = minimum !== undefined && number < Number(minimum);
    const isAbove = maximum !== undefined && number > Number(maximum);
    if (minimum !== undefined && maximum !== undefined) {
        const isCrossed = Number(minimum) > Number(maximum);
        if (isCrossed || (!isBelow && !isAbove)) {
            return null; // the settings form reports crossed limits
        }
        const nearestNumber = isBelow ? minimum : maximum;
        return { message: `${label} must be from ${minimum} to ${maximum}.`, nearestNumber };
    }
    if (isBelow) {
        return { message: `${label} must be ${minimum} or more.`, nearestNumber: minimum };
    }
    if (isAbove) {
        return { message: `${label} must be ${maximum} or less.`, nearestNumber: maximum };
    }
    return null;
}
