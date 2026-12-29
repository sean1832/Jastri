/** A menu or form that opens for one row at a time. */
export class RowPopup {
    /** Id of the value in the row it was last opened for. Null before that. */
    valueId = $state<number | null>(null);
    /** Button it hangs from. Null while it is closed. */
    anchor = $state.raw<HTMLElement | null>(null);

    /**
     * @param button - Button of the row it hangs from, "menu" for the "..." button and "type" for the type button.
     */
    constructor(private readonly button: "menu" | "type") {}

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
     */
    open(valueId: number): void {
        this.anchor = document.getElementById(`${this.button}-${valueId}`);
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

/** Menus and forms of the rows of one group or list. */
export interface RowPopupSet {
    /** Menu of the "..." button. */
    readonly menu: RowPopup;
    /** Menu of types. */
    readonly typeMenu: RowPopup;
    /** Settings of the value. */
    readonly settings: RowPopup;
    /** Form that makes a template from the value. */
    readonly templateForm: RowPopup;
}

/**
 * Menus and forms of the rows of one group or list, all closed.
 *
 * @returns Closed menus and forms.
 */
export function buildRowPopups(): RowPopupSet {
    return {
        menu: new RowPopup("menu"),
        typeMenu: new RowPopup("type"),
        settings: new RowPopup("menu"),
        templateForm: new RowPopup("menu"),
    };
}
