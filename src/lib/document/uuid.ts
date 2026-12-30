const EXAMPLE = "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70";
const UUID = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;

/**
 * New random UUID, version 4.
 *
 * @returns Text such as `0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70`, in lowercase.
 */
export function buildUuid(): string {
    // UUID version 4, https://www.rfc-editor.org/rfc/rfc9562. crypto.randomUUID only exists in a secure context
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40; // version
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
    const digits = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return [digits.slice(0, 8), digits.slice(8, 12), digits.slice(12, 16), digits.slice(16, 20), digits.slice(20)].join(
        "-",
    );
}

/**
 * Whether a text is a UUID.
 *
 * @param text - Text to check.
 * @returns True for a UUID of any version with its hyphens, in uppercase or lowercase.
 */
export function isUuid(text: string): boolean {
    return UUID.test(text);
}

/**
 * Whether more typing can turn a text into a UUID.
 *
 * @param text - Text to check.
 * @returns True for the start of a UUID, such as `0b9d3c5e-7a`, and for an empty text.
 */
export function isUuidStart(text: string): boolean {
    return text.length < EXAMPLE.length && isUuid(text + EXAMPLE.slice(text.length));
}
