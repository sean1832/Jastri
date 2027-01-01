import { findCommand } from "../controls/shortcuts";
import type { JsonValue } from "../document/value";
import type { RowSide } from "./insert-place";

/** Row of a field that its object lacks. It has a box, and nothing to rename, move, or remove. */
export interface MissingKeyRow {
    /** Whether no row follows in its object. */
    readonly isLast: boolean;
    /** Go into the box of the value. */
    readonly onFocusValue: () => void;
    /** Go on from the last box. */
    readonly onContinue: () => void;
}

/** Row that takes keys, with what they do. */
export interface KeyRow extends MissingKeyRow {
    readonly value: JsonValue;
    /** Whether the value shows as null, without a box. */
    readonly isNull: boolean;
    /** Whether the value is a new item that the user has not filled in. */
    readonly isBlankItem: boolean;
    readonly onRename: () => void;
    readonly onCopyValue: () => void;
    readonly onOpenMenu: () => void;
    readonly onOpenTypeMenu: () => void;
    /** Ask for the type of a new value beside the row. */
    readonly onInsert: (side: RowSide) => void;
    /** Receives -1 for up, 1 for down. */
    readonly onMove: (step: -1 | 1) => void;
    readonly onRemove: () => void;
    /** Show the rows of an object or list. */
    readonly onOpen: () => void;
    /** Show or hide the rows of an object or list. */
    readonly onToggle: () => void;
    /** Take back the new item. */
    readonly onCancelItem: () => void;
}

/**
 * Run a key press in the row of a field that its object lacks.
 *
 * @param event - Key press, handled by the element of the row.
 * @param row - Row that has the focus.
 */
export function runMissingRowKey(event: KeyboardEvent, row: MissingKeyRow): void {
    const { key, target: box, currentTarget: element } = event;
    if (event.isComposing || hasModifier(event)) {
        return;
    }
    if (box === element && (key === "Enter" || key === " " || key === "ArrowRight")) {
        event.preventDefault();
        row.onFocusValue();
        return;
    }
    if (key === "Escape" && box !== element && element instanceof HTMLElement) {
        event.preventDefault();
        element.focus();
        return;
    }
    if (key === "Enter" && row.isLast && box instanceof HTMLInputElement) {
        event.preventDefault();
        row.onContinue();
    }
}

/**
 * Run a key press in a row.
 *
 * @param event - Key press, handled by the element of the row.
 * @param row - Row that has the focus.
 */
export function runRowKey(event: KeyboardEvent, row: KeyRow): void {
    if (event.isComposing) {
        return;
    }
    const command = findCommand("row", event);
    if (command === null) {
        runPlainKey(event, row);
        return;
    }
    event.preventDefault();
    switch (command) {
        case "rename":
            row.onRename();
            break;
        case "copyValue":
            row.onCopyValue();
            break;
        case "openMenu":
            row.onOpenMenu();
            break;
        case "insertAbove":
            row.onInsert("above");
            break;
        case "insertBelow":
            row.onInsert("below");
            break;
        case "moveUp":
            row.onMove(-1);
            break;
        case "moveDown":
            row.onMove(1);
            break;
        default:
            command satisfies never;
    }
}

function runPlainKey(event: KeyboardEvent, row: KeyRow): void {
    const { key, target: box, currentTarget: element } = event;
    const { value } = row;
    if (box === element && (key === "Enter" || key === " ")) {
        event.preventDefault();
        if (!event.repeat) {
            activate(row);
        }
        return;
    }
    if (!(box instanceof HTMLElement)) {
        return;
    }
    const isOnRow = box === element || box.id === `heading-${value.id}`;
    if (isOnRow && (key === "ArrowLeft" || key === "ArrowRight")) {
        runSideArrow(event, row);
        return;
    }
    if (isOnRow && key === "Delete" && !hasModifier(event)) {
        event.preventDefault();
        if (!event.repeat) {
            row.onRemove(); // a held key would clear the whole object
        }
        return;
    }
    const boxId = `value-${value.id}`;
    if (box.id === boxId || box.id.startsWith(`${boxId}-`)) {
        runBoxKey(event, row, box); // a date and time has two boxes
    }
}

function runBoxKey(event: KeyboardEvent, row: KeyRow, box: HTMLElement): void {
    const { key, currentTarget: element } = event;
    const { value } = row;
    if (key === "Escape" && row.isBlankItem) {
        event.preventDefault();
        row.onCancelItem();
        return;
    }
    if (key === "Escape" && element instanceof HTMLElement) {
        event.preventDefault();
        element.focus(); // out of the box, the arrow keys then move between rows
        return;
    }
    if (key !== "Enter" || !row.isLast || !(box instanceof HTMLInputElement)) {
        return;
    }
    event.preventDefault();
    const isUnfinished = value.kind === "number" && box.value !== value.text;
    if (!event.repeat && !isUnfinished) {
        row.onContinue();
    }
}

// left to the name, right to the content
function runSideArrow(event: KeyboardEvent, row: KeyRow): void {
    if (hasModifier(event)) {
        return;
    }
    event.preventDefault();
    if (event.key === "ArrowLeft") {
        row.onRename();
        return;
    }
    if (isContainer(row)) {
        row.onOpen();
        return;
    }
    enterValue(row);
}

function activate(row: KeyRow): void {
    if (isContainer(row)) {
        row.onToggle();
        return;
    }
    enterValue(row);
}

function enterValue(row: KeyRow): void {
    if (row.isNull) {
        row.onOpenTypeMenu(); // no box to go into
        return;
    }
    row.onFocusValue();
}

function isContainer({ value }: KeyRow): boolean {
    return value.kind === "object" || value.kind === "list";
}

function hasModifier(event: KeyboardEvent): boolean {
    return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}
