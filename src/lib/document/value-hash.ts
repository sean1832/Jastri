import type { JsonValue } from "./value";

/**
 * Hash that tells whether another program changed a value. It is not for security.
 *
 * @param value - Value to hash.
 * @returns 14 hex digits. The same for the same data, whatever its spacing, comments, number format, or order of keys.
 */
export function hashValue(value: JsonValue): string {
    return hashText(writeCompact(value)).toString(16).padStart(14, "0");
}

// a program that writes the file again may change all that this leaves out
function writeCompact(value: JsonValue): string {
    switch (value.kind) {
        case "text":
            return JSON.stringify(value.text);
        case "number":
            return String(Number(value.text)); // 1.0 often comes back as 1
        case "boolean":
            return String(value.isTrue);
        case "null":
            return "null";
        case "object": {
            const fields = value.fields.map((field) => `${JSON.stringify(field.key)}:${writeCompact(field.value)}`);
            return `{${fields.sort().join(",")}}`;
        }
        case "list":
            return `[${value.items.map((item) => writeCompact(item.value)).join(",")}]`;
        default:
            return value satisfies never;
    }
}

// cyrb53, https://github.com/bryc/code/blob/master/jshash/experimental/cyrb53.js
// 53 bits, as CRC-32 would give two items of a long list the same hash too often
function hashText(text: string): number {
    let high = 0xdeadbeef;
    let low = 0x41c6ce57;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        high = Math.imul(high ^ code, 2654435761);
        low = Math.imul(low ^ code, 1597334677);
    }
    high = Math.imul(high ^ (high >>> 16), 2246822507);
    high ^= Math.imul(low ^ (low >>> 13), 3266489909);
    low = Math.imul(low ^ (low >>> 16), 2246822507);
    low ^= Math.imul(high ^ (high >>> 13), 3266489909);
    return 4294967296 * (2097151 & low) + (high >>> 0);
}
