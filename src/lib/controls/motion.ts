/** Time in which something slides to its place, in milliseconds. */
export const SLIDE_MILLISECONDS = 150;

const EASING = "ease-out";

/** Transition of an element that slides when its `translate` changes. */
export const SLIDE_TRANSITION = `translate ${SLIDE_MILLISECONDS}ms ${EASING}`;

/**
 * Whether the system asks for less motion.
 *
 * @returns True when things must change at once.
 */
export function isMotionReduced(): boolean {
    return matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * Slide an element from another place to the one where it is now.
 *
 * @param element - Element at its new place.
 * @param x - Distance of the old place to the right of the new one, in pixels.
 * @param y - Distance of the old place below the new one, in pixels.
 */
export function slideFrom(element: Element, x: number, y: number): void {
    if (isMotionReduced()) {
        return;
    }
    element.animate(
        { translate: [`${x}px ${y}px`, "0px 0px"] },
        { duration: SLIDE_MILLISECONDS, easing: EASING, composite: "add" },
    );
}

/**
 * Slide the copy of a dragged element to the place where the element is now.
 *
 * @param copy - Copy, at a fixed place in the window.
 * @param box - Place of the element in the window, in pixels.
 */
export async function slideOnto(copy: Element, { left, top, width }: DOMRect): Promise<void> {
    if (isMotionReduced()) {
        return;
    }
    const start = copy.getBoundingClientRect();
    const animation = copy.animate(
        {
            translate: ["0px 0px", `${left - start.left}px ${top - start.top}px`],
            width: [`${start.width}px`, `${width}px`],
        },
        { duration: SLIDE_MILLISECONDS, easing: EASING, composite: "replace", fill: "forwards" },
    );
    try {
        await animation.finished;
    } catch {
        // the copy was taken away before it landed
    }
}
