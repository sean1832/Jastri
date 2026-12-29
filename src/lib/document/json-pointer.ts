// JSON Pointer, https://datatracker.ietf.org/doc/html/rfc6901

/**
 * Pointer to a value in a file, such as `/dishes/0/tags/2`.
 *
 * @param steps - Keys and item numbers from the root to the value. Items count from 0.
 * @returns Pointer, empty for the root.
 */
export function writePointer(steps: readonly (string | number)[]): string {
    return steps.map((step) => `/${escapePointerPart(String(step))}`).join("");
}

/**
 * Steps of a pointer.
 *
 * @param pointer - Pointer to read.
 * @returns Keys and item numbers from the root, all as text. Undefined for text that is not a pointer.
 */
export function readPointer(pointer: string): readonly string[] | undefined {
    if (pointer === "") {
        return [];
    }
    const [start, ...parts] = pointer.split("/");
    return start === "" ? parts.map((part) => unescapePointerPart(part)) : undefined;
}

/**
 * Key as one part of a pointer.
 *
 * @param key - Key to escape.
 * @returns Key without the slash and tilde, which have a meaning in a pointer.
 */
export function escapePointerPart(key: string): string {
    return key.replaceAll("~", "~0").replaceAll("/", "~1");
}

/**
 * Key held by one part of a pointer.
 *
 * @param part - Part without its slash.
 * @returns Key as in the file.
 */
export function unescapePointerPart(part: string): string {
    return part.replaceAll("~1", "/").replaceAll("~0", "~");
}
