const EDGE_PIXELS = 48; // where the scrolling starts
const SPEED_MAX = 1200; // pixels per second, at the edge and past it

/**
 * Speed at which an area scrolls by itself while something is dragged near its start or end. The start is the upper
 * edge of an area that scrolls down, and the left edge of one that scrolls sideways.
 *
 * @param pointer - Distance of the pointer from the same edge of the window, in pixels.
 * @param start - Start of the area, measured in the same way.
 * @param end - End of the area, measured in the same way.
 * @returns Pixels per second, faster near the edge. Negative towards the start, 0 away from both edges.
 */
export function findScrollSpeed(pointer: number, start: number, end: number): number {
    const pastStart = start + EDGE_PIXELS - pointer;
    if (pastStart > 0) {
        return -SPEED_MAX * Math.min(1, pastStart / EDGE_PIXELS);
    }
    const pastEnd = pointer - (end - EDGE_PIXELS);
    if (pastEnd > 0) {
        return SPEED_MAX * Math.min(1, pastEnd / EDGE_PIXELS);
    }
    return 0;
}
