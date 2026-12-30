const TEXT_BOX = "input:not([type=checkbox], [type=range]), textarea, [contenteditable]";

/**
 * Box for text that an event happened in, also inside a shadow root.
 *
 * @param event - Event on the page.
 * @returns Input, text area, or editable element. Null outside one.
 */
export function findTextBox(event: Event): Element | null {
    const [target] = event.composedPath(); // the event itself only names the host of a shadow root
    return target instanceof Element ? target.closest(TEXT_BOX) : null;
}
