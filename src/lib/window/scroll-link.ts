/** Side that the user scrolls. The other one follows. */
export type ScrollLeader = "form" | "text";

/** A row of the form, and the line of the JSON where its value starts. */
export interface LinkedRow {
    /** Distance from the top of the form, in pixels. */
    readonly formTop: number;
    /** Distance from the top of the text, in pixels. */
    readonly textTop: number;
}

const TEXT_STEP_MAX_PIXELS = 600; // about a screen. More lines in one row would rush by

const SCROLL_KEYS: readonly string[] = ["PageUp", "PageDown", "Home", "End"];

/**
 * Tell when the user scrolls one of two elements. Other scrolling stays unreported, such as going to a selected row or
 * following the other element.
 *
 * @param form - Element that scrolls the form.
 * @param text - Element that scrolls the text. It can be in a shadow root.
 * @param onScroll - Receives the element that the user scrolls.
 * @returns Stops the reports.
 */
export function followScrolling(
    form: HTMLElement,
    text: HTMLElement,
    onScroll: (leader: ScrollLeader) => void,
): () => void {
    let leader: ScrollLeader | null = null;
    const listeners = new AbortController();
    const { signal } = listeners;
    const elements = [
        { side: "form", element: form },
        { side: "text", element: text },
    ] as const;

    for (const { side, element } of elements) {
        const lead = (): void => {
            leader = side;
        };
        element.addEventListener("wheel", lead, { signal, passive: true });
        element.addEventListener("touchmove", lead, { signal, passive: true });
        element.addEventListener("scroll", () => leader === side && onScroll(side), { signal });
    }

    // a press on a scroll bar has the scrolling element itself as its target
    const readPress = (event: PointerEvent): void => {
        const [target] = event.composedPath();
        const isMiddleButton = event.button === 1; // scrolls with the pointer
        const pressed = elements.find(({ element }) => {
            return target === element || (isMiddleButton && event.composedPath().includes(element));
        });
        leader = pressed?.side ?? null;
    };
    // in the text these keys move the cursor, and the selection brings its row on screen
    const readKey = (event: KeyboardEvent): void => {
        const isFormScrolled = SCROLL_KEYS.includes(event.key) && event.composedPath().includes(form);
        leader = isFormScrolled ? "form" : null;
    };
    window.addEventListener("pointerdown", readPress, { signal, capture: true });
    window.addEventListener("keydown", readKey, { signal, capture: true });
    return () => listeners.abort();
}

/**
 * Rows that can guide the scrolling. Of several rows on one line of the text, only the first one can.
 *
 * @param rows - Rows on screen, from top to bottom.
 * @returns Rows that start further down than the one before, on both sides.
 */
export function pickGuidingRows(rows: readonly LinkedRow[]): LinkedRow[] {
    const picked: LinkedRow[] = [];
    let last: LinkedRow = { formTop: 0, textTop: 0 }; // both sides start together
    for (const row of rows) {
        if (row.formTop > last.formTop && row.textTop > last.textTop) {
            picked.push(row);
            last = row;
        }
    }
    return picked;
}

/**
 * How far the following side must be scrolled down. Between two rows it moves evenly, so a closed object with many
 * lines holds the form at its row. The text in turn waits at the first of the lines until the form is past the row.
 *
 * @param rows - Rows from `pickGuidingRows`.
 * @param leader - Side that the user scrolls.
 * @param top - Distance that it is scrolled down, in pixels.
 * @returns Distance for the other side, in pixels.
 */
export function findFollowingTop(rows: readonly LinkedRow[], leader: ScrollLeader, top: number): number {
    let start = { leading: 0, following: 0 };
    for (const { formTop, textTop } of rows) {
        const row =
            leader === "form" ? { leading: formTop, following: textTop } : { leading: textTop, following: formTop };
        if (row.leading > top) {
            if (leader === "form" && row.following - start.following > TEXT_STEP_MAX_PIXELS) {
                return start.following;
            }
            const passedFraction = (top - start.leading) / (row.leading - start.leading);
            return start.following + (row.following - start.following) * passedFraction;
        }
        start = row;
    }
    return start.following;
}
