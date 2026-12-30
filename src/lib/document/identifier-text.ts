/** Every format that an ID can have. */
export const IDENTIFIER_FORMATS = ["uuidV4", "uuidV7", "ulid", "nanoId"] as const;

/** Format of an ID. UUID v7 and ULID start with the time, so they sort by it. */
export type IdentifierFormat = (typeof IDENTIFIER_FORMATS)[number];

/** How an ID is written. */
export interface IdentifierStyle {
    /** Undefined for UUID v4. */
    readonly identifierFormat?: IdentifierFormat;
    /** Whether a UUID has no hyphens. Undefined for no. */
    readonly isCompact?: boolean;
}

/** What tells one kind of ID from other texts. */
interface IdentifierLook {
    readonly name: string;
    readonly pattern: RegExp;
    readonly example: string;
}

const UUID: IdentifierLook = {
    name: "a UUID",
    pattern: /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i,
    example: "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70",
};
const COMPACT_UUID: IdentifierLook = {
    name: "a UUID without hyphens",
    pattern: /^[\da-f]{32}$/i,
    example: "0b9d3c5e7a414f269c8d2e6f1a3b5c70",
};
// 26 digits hold 130 bits and a ULID has 128, so the first is 7 at most
const ULID: IdentifierLook = {
    name: "a ULID",
    pattern: /^[0-7][\dA-HJKMNP-TV-Z]{25}$/i,
    example: "01ARZ3NDEKTSV4RRFFQ69G5FAV",
};
const NANO_ID: IdentifierLook = {
    name: "a Nano ID of 21 characters",
    pattern: /^[\w-]{21}$/,
    example: "V1StGXR8_Z5jdHi6B-myT",
};

// Crockford's Base32, https://www.crockford.com/base32.html
const ULID_DIGITS = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const ULID_TIME_LENGTH = 10;
const ULID_RANDOM_LENGTH = 16;

const NANO_ID_CHARACTERS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_-";
const NANO_ID_LENGTH = 21;

/**
 * New ID.
 *
 * @param style - How to write it.
 * @returns Text such as `0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70`. The letters of a UUID are lowercase, those of a ULID
 * uppercase.
 */
export function buildIdentifier({ identifierFormat = "uuidV4", isCompact }: IdentifierStyle): string {
    switch (identifierFormat) {
        case "uuidV4":
            return buildUuid(4, isCompact);
        case "uuidV7":
            return buildUuid(7, isCompact);
        case "ulid":
            return buildUlid();
        case "nanoId":
            return buildRandomText(NANO_ID_CHARACTERS, NANO_ID_LENGTH);
        default:
            return identifierFormat satisfies never;
    }
}

/**
 * Whether a text is an ID of some style.
 *
 * @param text - Text to check.
 * @param style - How the ID should be written.
 * @returns True for one that fits. A UUID may have any version. The letters of a UUID or ULID may have any case.
 */
export function isIdentifier(text: string, style: IdentifierStyle): boolean {
    return getLook(style).pattern.test(text);
}

/**
 * Whether more typing can turn a text into an ID.
 *
 * @param text - Text to check.
 * @param style - How the ID should be written.
 * @returns True for the start of one, such as `0b9d3c5e-7a`, and for an empty text.
 */
export function isIdentifierStart(text: string, style: IdentifierStyle): boolean {
    const { pattern, example } = getLook(style);
    return text.length < example.length && pattern.test(text + example.slice(text.length));
}

/**
 * Style in words, for a message.
 *
 * @param style - How an ID should be written.
 * @returns Name with an example, such as "a ULID, such as 01ARZ3NDEKTSV4RRFFQ69G5FAV".
 */
export function describeIdentifier(style: IdentifierStyle): string {
    const { name, example } = getLook(style);
    return `${name}, such as ${example}`;
}

/**
 * Whether a format is a UUID, which can go without hyphens.
 *
 * @param identifierFormat - Format to look at. Undefined for UUID v4.
 * @returns True for UUID v4 and v7.
 */
export function isUuidFormat(identifierFormat: IdentifierFormat | undefined): boolean {
    return identifierFormat === undefined || identifierFormat === "uuidV4" || identifierFormat === "uuidV7";
}

/**
 * Style that a text is written in.
 *
 * @param text - Text to look at.
 * @returns Style, null for a text that is no ID. Any version of a UUID but 7 counts as 4.
 */
export function findIdentifierStyle(text: string): IdentifierStyle | null {
    if (UUID.pattern.test(text) || COMPACT_UUID.pattern.test(text)) {
        const digits = text.replaceAll("-", "");
        const isCompact = digits === text ? true : undefined;
        return { identifierFormat: digits[12] === "7" ? "uuidV7" : undefined, isCompact };
    }
    if (ULID.pattern.test(text)) {
        return { identifierFormat: "ulid" };
    }
    // words such as "chocolate-cake-recipe" have 21 characters too
    const isMixedCase = /[a-z]/.test(text) && /[A-Z]/.test(text);
    return isMixedCase && NANO_ID.pattern.test(text) ? { identifierFormat: "nanoId" } : null;
}

function getLook({ identifierFormat = "uuidV4", isCompact }: IdentifierStyle): IdentifierLook {
    switch (identifierFormat) {
        case "uuidV4":
        case "uuidV7":
            return isCompact ? COMPACT_UUID : UUID;
        case "ulid":
            return ULID;
        case "nanoId":
            return NANO_ID;
        default:
            return identifierFormat satisfies never;
    }
}

// https://www.rfc-editor.org/rfc/rfc9562. crypto.randomUUID only exists in a secure context, and has no version 7
function buildUuid(version: 4 | 7, isCompact = false): string {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    if (version === 7) {
        // 48 bits, the milliseconds since 1970
        const time = new DataView(bytes.buffer);
        const now = Date.now();
        time.setUint16(0, Math.floor(now / 2 ** 32));
        time.setUint32(2, now % 2 ** 32);
    }
    bytes[6] = (bytes[6] & 0x0f) | (version << 4);
    bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
    const digits = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
    return isCompact ? digits : digits.replace(/^(.{8})(.{4})(.{4})(.{4})/, "$1-$2-$3-$4-");
}

// https://github.com/ulid/spec
function buildUlid(): string {
    let time = Date.now();
    let timeText = "";
    for (let i = 0; i < ULID_TIME_LENGTH; i++) {
        timeText = ULID_DIGITS[time % 32] + timeText;
        time = Math.floor(time / 32);
    }
    return timeText + buildRandomText(ULID_DIGITS, ULID_RANDOM_LENGTH);
}

// every character is as likely, as 256 is a multiple of 32 and of 64
function buildRandomText(characters: string, length: number): string {
    const bytes = crypto.getRandomValues(new Uint8Array(length));
    return Array.from(bytes, (byte) => characters[byte % characters.length]).join("");
}
