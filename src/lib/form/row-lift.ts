import { slideFrom, slideOnto } from "../controls/motion";

const HANDLE_PIXELS = 16; // left of the row
// the hover color of a row reaches past its text by this much. On the right it is the menu button and 5px after it
const LEFT_PADDING_PIXELS = 14;
const RIGHT_PADDING_PIXELS = 31;
const GHOST_CLASS =
    "bg-popover text-foreground pointer-events-none fixed z-50 grid gap-x-2.5 overflow-hidden [&>:first-child]:col-span-full rounded-sm opacity-85 shadow-lg";

/** Row that is picked up. A copy of it follows the pointer, and the row itself is invisible. */
export class RowLift {
    /** Room that the row takes on the page, in pixels. The rows after an open object or list move up when it closes. */
    readonly roomPixels: number;
    /** Height of the row, in pixels. */
    readonly heightPixels: number;
    private readonly innerRows: HTMLElement | null;
    private readonly ghost: HTMLElement;

    /**
     * Pick up a row. An open object or list is closed for the drag.
     *
     * @param form - Element around all rows.
     * @param row - Row to pick up.
     * @param block - The row with everything inside it.
     * @param handle - Drag handle of the row.
     */
    constructor(
        private readonly form: Element,
        row: HTMLElement,
        private readonly block: HTMLElement,
        handle: Element,
    ) {
        const tops = readTops(form);
        this.ghost = buildGhost(row, handle);
        document.body.append(this.ghost);
        this.innerRows = row !== block && row.nextElementSibling instanceof HTMLElement ? row.nextElementSibling : null;
        if (this.innerRows !== null) {
            this.innerRows.hidden = true;
        }
        const { top, height } = block.getBoundingClientRect();
        const next = block.nextElementSibling;
        const isLast = next === null || next.contains(handle); // the drag layer comes after the rows
        this.heightPixels = height;
        this.roomPixels = isLast ? height : next.getBoundingClientRect().top - top;
        block.style.opacity = "0"; // a row that is not visible at all would lose the focus
        slideRowsFrom(form, tops);
    }

    /**
     * Move the copy with the pointer.
     *
     * @param x - Distance of the pointer from its press to the right, in pixels.
     * @param y - Distance of the pointer from its press down, in pixels.
     */
    follow(x: number, y: number): void {
        this.ghost.style.transform = `translate(${x}px, ${y}px)`;
    }

    /**
     * Put the row down. All rows slide from where they look to be now, and the copy slides onto the row.
     *
     * @param rowId - Id of the row on the page.
     * @param change - Puts the page in its new order.
     */
    async land(rowId: string, change: () => Promise<void>): Promise<void> {
        const tops = readTops(this.form);
        tops.delete(rowId); // the copy slides in its place
        this.block.style.opacity = "";
        if (this.innerRows !== null) {
            this.innerRows.hidden = false;
        }
        await change();
        slideRowsFrom(this.form, tops);
        const row = document.getElementById(rowId); // another element in another object
        if (row !== null) {
            row.style.opacity = "0";
            await slideOnto(this.ghost, findGhostBox(row));
            row.style.opacity = "";
        }
        this.ghost.remove();
    }

    /** Take the copy away, for a form that is gone. */
    remove(): void {
        this.ghost.remove();
    }
}

function buildGhost(row: HTMLElement, handle: Element): HTMLElement {
    const { left, top, width } = findGhostBox(row);
    const ghost = document.createElement("div");
    ghost.className = GHOST_CLASS;
    ghost.inert = true;
    ghost.setAttribute("data-row-ghost", "");
    ghost.style.left = `${left}px`;
    ghost.style.top = `${top}px`;
    ghost.style.width = `${width}px`;
    ghost.style.paddingLeft = `${HANDLE_PIXELS + LEFT_PADDING_PIXELS}px`;
    ghost.style.paddingRight = `${RIGHT_PADDING_PIXELS}px`;
    // the columns of a row are those of the element around it
    ghost.style.gridTemplateColumns =
        row.parentElement === null ? "" : getComputedStyle(row.parentElement).gridTemplateColumns;
    const copy = row.cloneNode(true) as HTMLElement; // a clone has the type of its source
    const handleCopy = handle.cloneNode(true) as HTMLElement;
    handleCopy.style.left = "0px";
    ghost.append(copy, handleCopy);
    for (const element of ghost.querySelectorAll("[id]")) {
        element.removeAttribute("id"); // the page finds rows by id
    }
    return ghost;
}

// the first element in a row is as wide as its hover color, the row may not be
function findGhostBox(row: Element): DOMRect {
    const { left, width } = (row.firstElementChild ?? row).getBoundingClientRect();
    const { top, height } = row.getBoundingClientRect();
    return new DOMRect(left - HANDLE_PIXELS, top, width + HANDLE_PIXELS, height);
}

function readTops(form: Element): Map<string, number> {
    const tops = new Map<string, number>();
    for (const row of form.querySelectorAll("[id^=row-], [id^=add-]")) {
        const { top, height } = row.getBoundingClientRect();
        if (height > 0) {
            tops.set(row.id, top); // the rows in the picked up object have no height
        }
    }
    return tops;
}

// by id, as a row can be another element after an edit
function slideRowsFrom(form: Element, oldTops: ReadonlyMap<string, number>): void {
    const newTops = readTops(form); // all before the first slide, or each one makes the browser measure again
    for (const [id, top] of newTops) {
        const oldTop = oldTops.get(id) ?? top;
        const isNearWindow = Math.max(top, oldTop) > -innerHeight && Math.min(top, oldTop) < innerHeight;
        const row = document.getElementById(id);
        if (row !== null && isNearWindow && Math.abs(oldTop - top) >= 1) {
            slideFrom(row, 0, oldTop - top);
        }
    }
}
