import { resolveLimits } from "../document/checks";
import type { Shape } from "../document/shape";

/** What a slider needs, as number text. */
export interface SliderRange {
    readonly minimum: string;
    readonly maximum: string;
    /** Distance between two places of the slider, above 0. */
    readonly step: string;
}

/**
 * Range of a slider for a number.
 *
 * @param shape - Settings of the number, undefined inside a list.
 * @returns Range, null without both limits or without room between them. For integers, both limits and the step are integers. A step that is missing or does not fit is 1, or 0.01 for a range of 1 or less.
 */
export function findSliderRange(shape: Shape | undefined): SliderRange | null {
    const { step, isInteger = false } = shape ?? {};
    const { minimum, maximum } = resolveLimits(shape ?? {});
    if (minimum === undefined || maximum === undefined) {
        return null;
    }
    const length = Number(maximum) - Number(minimum);
    if (!(length > 0)) {
        return null;
    }
    if (step !== undefined && Number(step) > 0 && (!isInteger || Number.isInteger(Number(step)))) {
        return { minimum, maximum, step };
    }
    return { minimum, maximum, step: length <= 1 && !isInteger ? "0.01" : "1" };
}
