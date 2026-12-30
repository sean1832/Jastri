/** Part of the page. Elements have all of it. */
export interface PageNode<Node> {
    readonly parentElement: Node | null;
    readonly firstElementChild: Node | null;
    readonly nextElementSibling: Node | null;
    contains(other: Node | null): boolean;
}

/** Gap between two elements. */
export interface PagePlace<Node> {
    readonly parent: Node;
    /** Element after the gap. Null for the end of the parent. */
    readonly before: Node | null;
}

/** What lies between two places. */
export interface PageSpan<Node> {
    /** Elements that lie between the places as a whole. The parts of such an element are left out. */
    readonly whole: readonly Node[];
    /** Elements around the first place only. */
    readonly left: readonly Node[];
    /** Elements around the last place only. */
    readonly entered: readonly Node[];
}

/**
 * Elements between two places on the page, at any depth.
 *
 * @param start - First place, from the top of the page.
 * @param end - Last place.
 * @returns What lies between them.
 */
export function findBetween<Node extends PageNode<Node>>(start: PagePlace<Node>, end: PagePlace<Node>): PageSpan<Node> {
    const whole: Node[] = [];
    const left: Node[] = [];
    const entered: Node[] = [];
    let parent = start.parent;
    let next = start.before;
    while (parent !== end.parent || next !== end.before) {
        if (next === null) {
            if (parent.parentElement === null) {
                break; // the end comes before the start
            }
            left.push(parent);
            next = parent.nextElementSibling;
            parent = parent.parentElement;
        } else if (next.contains(end.parent)) {
            entered.push(next);
            parent = next;
            next = next.firstElementChild;
        } else {
            whole.push(next);
            next = next.nextElementSibling;
        }
    }
    return { whole, left, entered };
}
