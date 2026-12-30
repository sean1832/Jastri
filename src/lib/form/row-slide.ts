import { isMotionReduced, SLIDE_TRANSITION } from "../controls/motion";
import { findBetween } from "./rows-between";
import type { PagePlace } from "./rows-between";

/** Rows that make room for a dragged row. The page keeps its layout, they only look moved. */
export class RowSlide {
    private readonly shifts = new Map<HTMLElement, number>(); // pixels, 0 for one on its way back
    private readonly guides = new Set<HTMLElement>();

    /**
     * Shift everything between two places, and put back what lies outside them.
     *
     * @param start - First place, from the top of the page.
     * @param end - Last place.
     * @param shift - Distance down, in pixels. Negative for up.
     */
    show(start: PagePlace<Element>, end: PagePlace<Element>, shift: number): void {
        const { whole, left, entered } = findBetween(start, end);
        const moved = new Set(whole);
        for (const element of this.shifts.keys()) {
            if (!moved.has(element)) {
                this.shiftElement(element, 0);
            }
        }
        for (const element of moved) {
            if (element instanceof HTMLElement) {
                this.shiftElement(element, shift);
            }
        }
        this.resetGuides();
        // the box around the rows of an object stays, so its guide line follows its rows by itself
        this.moveGuides(left, "--guide-bottom", -shift);
        this.moveGuides(entered, "--guide-top", shift);
    }

    /** Put everything back, with a slide. */
    hide(): void {
        for (const element of this.shifts.keys()) {
            this.shiftElement(element, 0);
        }
        this.resetGuides();
    }

    /** Put everything back at once, for a page that changes. */
    clear(): void {
        for (const element of this.shifts.keys()) {
            element.style.translate = "";
            element.style.transition = "";
        }
        this.shifts.clear();
        this.resetGuides();
    }

    /**
     * Whether an element looks moved, by itself or with an element around it.
     *
     * @param element - Element on the page.
     * @returns False also for an element on its way back.
     */
    isMoved(element: Element): boolean {
        for (let around: Element | null = element; around !== null; around = around.parentElement) {
            if (around instanceof HTMLElement && (this.shifts.get(around) ?? 0) !== 0) {
                return true;
            }
        }
        return false;
    }

    private shiftElement(element: HTMLElement, shift: number): void {
        if (this.shifts.get(element) === shift) {
            return;
        }
        this.shifts.set(element, shift);
        element.style.transition = isMotionReduced() ? "none" : SLIDE_TRANSITION;
        element.style.translate = `0px ${shift}px`;
    }

    private moveGuides(elements: readonly Element[], property: string, distance: number): void {
        for (const element of elements) {
            if (element instanceof HTMLElement && element.hasAttribute("data-guide")) {
                element.style.setProperty(property, `${distance}px`);
                this.guides.add(element);
            }
        }
    }

    private resetGuides(): void {
        for (const guide of this.guides) {
            guide.style.removeProperty("--guide-top");
            guide.style.removeProperty("--guide-bottom");
        }
        this.guides.clear();
    }
}
