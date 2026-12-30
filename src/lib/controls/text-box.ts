import { IS_MAC } from "./shortcut-key";

const TEXT_BOX = "input:not([type=checkbox], [type=range]), textarea, [contenteditable]";

/**
 * Box for text that an event happened in, also inside a shadow root.
 *
 * @param event - Event on the page.
 * @returns Input, text area, or editable element. Null outside one.
 */
export function findTextBox(event: Event): HTMLElement | null {
    const [target] = event.composedPath(); // the event itself only names the host of a shadow root
    return target instanceof Element ? target.closest<HTMLElement>(TEXT_BOX) : null;
}

/**
 * Whether the text of a box can only be read.
 *
 * @param box - Input, text area, or editable element.
 * @returns Whether typing changes nothing.
 */
export function isReadOnlyBox(box: HTMLElement): boolean {
    return box.matches(":disabled, [readonly], [aria-readonly=true]");
}

/**
 * Whether there is text to cut or copy.
 *
 * @param box - Input, text area, or editable element.
 * @returns Whether text is selected. Always true for an editable element, as a text editor then takes the whole line.
 */
export function hasTextToCopy(box: HTMLElement): boolean {
    return !isInput(box) || readSelectedText(box) !== "";
}

/**
 * Copy the selected text.
 *
 * @param box - Box with the focus.
 * @throws DOMException when the clipboard does not take it.
 */
export async function copyText(box: HTMLElement): Promise<void> {
    await navigator.clipboard.writeText(isInput(box) ? readSelectedText(box) : sendClipboardEvent(box, "copy"));
}

/**
 * Copy the selected text and remove it.
 *
 * @param box - Box with the focus.
 * @throws DOMException when the clipboard does not take it. The text then stays.
 */
export async function cutText(box: HTMLElement): Promise<void> {
    await copyText(box);
    if (isInput(box)) {
        document.execCommand("delete"); // in the undo of the box, unlike a new value
        return;
    }
    sendClipboardEvent(box, "cut");
}

/**
 * Put a text in the place of the selected one.
 *
 * @param box - Box with the focus.
 * @param text - Text to put in. Nothing happens when it is empty.
 */
export function pasteText(box: HTMLElement, text: string): void {
    if (text === "") {
        return;
    }
    if (isInput(box)) {
        document.execCommand("insertText", false, text); // in the undo of the box, unlike a new value
        return;
    }
    sendClipboardEvent(box, "paste", text);
}

/**
 * Select the whole text.
 *
 * @param box - Box with the focus.
 */
export function selectAllText(box: HTMLElement): void {
    if (isInput(box)) {
        box.select();
        return;
    }
    sendShortcut(box, "a"); // a text editor draws only the lines on screen
}

/**
 * Undo or redo, as the shortcut does in the box.
 *
 * @param box - Box with the focus.
 * @param command - What to do.
 */
export function moveInUndo(box: HTMLElement, command: "undo" | "redo"): void {
    const isHandled = sendShortcut(box, command === "undo" ? "z" : "y");
    if (!isHandled) {
        document.execCommand(command); // undo of the box alone
    }
}

function isInput(box: HTMLElement): box is HTMLInputElement | HTMLTextAreaElement {
    return box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement;
}

function readSelectedText({ value, selectionStart, selectionEnd }: HTMLInputElement | HTMLTextAreaElement): string {
    return value.slice(selectionStart ?? 0, selectionEnd ?? 0);
}

// a text editor cuts, copies, and pastes by itself on these events
function sendClipboardEvent(box: HTMLElement, type: "cut" | "copy" | "paste", text = ""): string {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/plain", text);
    box.dispatchEvent(new ClipboardEvent(type, { clipboardData, bubbles: true, cancelable: true, composed: true }));
    return clipboardData.getData("text/plain");
}

// tells whether anything took the key press
function sendShortcut(box: HTMLElement, key: string): boolean {
    const press = new KeyboardEvent("keydown", {
        key,
        ctrlKey: !IS_MAC,
        metaKey: IS_MAC,
        bubbles: true,
        cancelable: true,
        composed: true,
    });
    return !box.dispatchEvent(press);
}
