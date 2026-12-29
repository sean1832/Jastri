/** Place on screen that a menu hangs from, in place of a button. */
export interface MenuPoint {
    readonly getBoundingClientRect: () => DOMRect;
}

/**
 * Place of a right-click. For the menu key of the keyboard, this is in the element with the focus.
 *
 * @param event - Event that asks for the menu.
 * @returns Point without a size.
 */
export function buildMenuPoint({ clientX, clientY }: MouseEvent): MenuPoint {
    return { getBoundingClientRect: () => new DOMRect(clientX, clientY) };
}
