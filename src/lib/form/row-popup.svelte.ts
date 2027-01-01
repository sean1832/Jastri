import type { MenuPoint } from "../controls/menu-point";

/** A menu or form that opens for one row at a time. */
export class RowPopup {
    /** Id of the value in the row it was last opened for. Null before that. */
    valueId = $state<number | null>(null);
    /** Button it hangs from, or the place of a right-click. Null while it is closed. */
    anchor = $state.raw<HTMLElement | MenuPoint | null>(null);

    /**
     * @param button - Button of the row it hangs from, "menu" for the "..." button, "type" for the type button, and
     * "item-type" for the one of a list.
     */
    constructor(private readonly button: "menu" | "type" | "item-type") {}

    /**
     * Whether it is open for a row.
     *
     * @param valueId - Id of the value in the row.
     * @returns Whether it is open for the row.
     */
    isOpen(valueId: number): boolean {
        return this.anchor !== null && this.valueId === valueId;
    }

    /**
     * Open it for a row.
     *
     * @param valueId - Id of the value in the row.
     * @param point - Place of a right-click. Its button by default.
     */
    open(valueId: number, point?: MenuPoint): void {
        this.anchor = point ?? document.getElementById(`${this.button}-${valueId}`);
        this.valueId = valueId;
    }

    /**
     * Open it for a row, or close it when it is open for that row.
     *
     * @param valueId - Id of the value in the row.
     */
    toggle(valueId: number): void {
        if (this.isOpen(valueId)) {
            this.close();
            return;
        }
        this.open(valueId);
    }

    /** Close it. The row stays known, as a closing menu still shows. */
    close(): void {
        this.anchor = null;
    }
}

/** Menus and forms of the rows of one object or list. */
export interface RowPopupSet {
    /** Menu of the "..." button. */
    readonly menu: RowPopup;
    /** Menu of types. */
    readonly typeMenu: RowPopup;
    /** Menu of item types of a list. */
    readonly itemTypeMenu: RowPopup;
    /** Form that makes a template from the value. */
    readonly templateForm: RowPopup;
}

/**
 * Menus and forms of the rows of one object or list, all closed.
 *
 * @returns Closed menus and forms.
 */
export function buildRowPopups(): RowPopupSet {
    return {
        menu: new RowPopup("menu"),
        typeMenu: new RowPopup("type"),
        itemTypeMenu: new RowPopup("item-type"),
        templateForm: new RowPopup("menu"),
    };
}
