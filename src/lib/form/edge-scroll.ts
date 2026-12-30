const EDGE_PIXELS = 48; // where the scrolling starts
const SPEED_MAX = 1200; // pixels per second, at the edge and past it

/**
 * Speed at which an area scrolls by itself while something is dragged near its upper or lower edge.
 *
 * @param pointerY - Distance of the pointer from the top of the window, in pixels.
 * @param top - Upper edge of the area, measured in the same way.
 * @param bottom - Lower edge of the area, measured in the same way.
 * @returns Pixels per second, faster near the edge. Negative for up, 0 away from both edges.
 */
export function findScrollSpeed(pointerY: number, top: number, bottom: number): number {
    const pastTop = top + EDGE_PIXELS - pointerY;
    if (pastTop > 0) {
        return -SPEED_MAX * Math.min(1, pastTop / EDGE_PIXELS);
    }
    const pastBottom = pointerY - (bottom - EDGE_PIXELS);
    if (pastBottom > 0) {
        return SPEED_MAX * Math.min(1, pastBottom / EDGE_PIXELS);
    }
    return 0;
}
