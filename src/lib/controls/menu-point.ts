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

const WINDOW_EDGE_PIXELS = 8;

/**
 * Where a menu starts along one side of the window. It goes to the other side of the pointer when it does not fit.
 *
 * @param pointer - Place of the pointer, in pixels.
 * @param length - Length of the menu, in pixels.
 * @param windowLength - Length of the window, in pixels.
 * @returns Start of the menu, in pixels.
 */
export function findMenuStart(pointer: number, length: number, windowLength: number): number {
    if (pointer + length + WINDOW_EDGE_PIXELS <= windowLength) {
        return pointer;
    }
    return Math.max(WINDOW_EDGE_PIXELS, pointer - length);
}
