import { afterEach, expect, test, vi } from "vitest";
import {
    IDENTIFIER_FORMATS,
    buildIdentifier,
    describeIdentifier,
    findIdentifierStyle,
    isIdentifier,
    isIdentifierStart,
    rewriteIdentifier,
} from "./identifier-text";
import type { IdentifierStyle } from "./identifier-text";

const COMPACT: IdentifierStyle = { isCompact: true };
const ULID: IdentifierStyle = { identifierFormat: "ulid" };
const NANO_ID: IdentifierStyle = { identifierFormat: "nanoId" };

const STYLES: readonly IdentifierStyle[] = [
    ...IDENTIFIER_FORMATS.map((identifierFormat) => ({ identifierFormat })),
    COMPACT,
    { identifierFormat: "uuidV7", isCompact: true },
];

afterEach(() => {
    vi.useRealTimers();
});

test.each(STYLES)("makes a different ID each time that fits %j", (style) => {
    const texts = Array.from({ length: 200 }, () => buildIdentifier(style));
    expect(new Set(texts).size).toBe(200);
    expect(texts.every((text) => isIdentifier(text, style))).toBe(true);
});

test("puts the version and the variant into a UUID", () => {
    const form = (version: number): RegExp => {
        return new RegExp(`^[\\da-f]{8}-[\\da-f]{4}-${version}[\\da-f]{3}-[89ab][\\da-f]{3}-[\\da-f]{12}$`);
    };
    for (let i = 0; i < 50; i++) {
        expect(buildIdentifier({})).toMatch(form(4));
        expect(buildIdentifier({ identifierFormat: "uuidV7" })).toMatch(form(7));
    }
});

test("starts a UUID v7 and a ULID with the time, as in the examples of their specifications", () => {
    vi.useFakeTimers();
    vi.setSystemTime(0x017f22e279b0);
    expect(buildIdentifier({ identifierFormat: "uuidV7" })).toMatch(/^017f22e2-79b0-7/);
    vi.setSystemTime(1469918176385);
    expect(buildIdentifier(ULID)).toMatch(/^01ARYZ6S41/);
});

test.each<[string, IdentifierStyle]>([
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70", {}],
    ["0B9D3C5E-7A41-4F26-9C8D-2E6F1A3B5C70", {}],
    ["01890a5d-ac96-774b-bcce-b302099a8057", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70", { identifierFormat: "uuidV7" }],
    ["00000000-0000-0000-0000-000000000000", {}],
    ["0b9d3c5e7a414f269c8d2e6f1a3b5c70", COMPACT],
    ["01ARZ3NDEKTSV4RRFFQ69G5FAV", ULID],
    ["01arz3ndektsv4rrffq69g5fav", ULID],
    ["V1StGXR8_Z5jdHi6B-myT", NANO_ID],
])("takes %s for an ID of %j", (text, style) => {
    expect(isIdentifier(text, style)).toBe(true);
});

test.each<[string, IdentifierStyle]>([
    ["", {}],
    ["42", {}],
    ["0b9d3c5e7a414f269c8d2e6f1a3b5c70", {}],
    ["{0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70}", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7g", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70\n", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70", COMPACT],
    ["81ARZ3NDEKTSV4RRFFQ69G5FAV", ULID],
    ["01ARZ3NDEKTSV4RRFFQ69G5FAU", ULID],
    ["01ARZ3NDEKTSV4RRFFQ69G5FA", ULID],
    ["V1StGXR8_Z5jdHi6B-my", NANO_ID],
    ["V1StGXR8 Z5jdHi6B-myT", NANO_ID],
])("does not take %j for an ID of %j", (text, style) => {
    expect(isIdentifier(text, style)).toBe(false);
});

test.each<[string, IdentifierStyle]>([
    ["", {}],
    ["0b9d3c5e", {}],
    ["0b9d3c5e-", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7", {}],
    ["0b9d3c5e7", COMPACT],
    ["01A", ULID],
    ["V1", NANO_ID],
])("takes %j for the start of %j", (text, style) => {
    expect(isIdentifierStart(text, style)).toBe(true);
});

test.each<[string, IdentifierStyle]>([
    ["user-1", {}],
    ["0b9d3c5e7", {}],
    ["0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70", {}],
    ["9", ULID],
    ["a b", NANO_ID],
])("does not take %j for the start of %j", (text, style) => {
    expect(isIdentifierStart(text, style)).toBe(false);
});

test.each(STYLES)("finds the style of a text written in %j", (style) => {
    const found = findIdentifierStyle(buildIdentifier(style));
    const { identifierFormat, isCompact } = style;
    const expectedFormat = identifierFormat === "uuidV4" ? undefined : identifierFormat;
    expect(found).toEqual({ identifierFormat: expectedFormat, isCompact });
});

test.each(["", "user-1", "chocolate-cake-recipe"])("finds no style for %j", (text) => {
    expect(findIdentifierStyle(text)).toBeNull();
});

const UUID_V4 = "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70";

test("keeps a UUID when only its hyphens change", () => {
    const compact = UUID_V4.replaceAll("-", "");
    expect(rewriteIdentifier(UUID_V4, {}, { isCompact: true })).toBe(compact);
    expect(rewriteIdentifier(compact, { isCompact: true }, {})).toBe(UUID_V4);
    const uuidV7 = buildIdentifier({ identifierFormat: "uuidV7" });
    expect(rewriteIdentifier(uuidV7, {}, { isCompact: true })).toBe(uuidV7.replaceAll("-", ""));
});

test.each(STYLES)("rewrites an ID to %j", (style) => {
    for (const oldStyle of STYLES) {
        const rewritten = rewriteIdentifier(buildIdentifier(oldStyle), oldStyle, style);
        expect(findIdentifierStyle(rewritten)).toEqual(findIdentifierStyle(buildIdentifier(style)));
    }
});

test("keeps the time between a UUID v7 and a ULID", () => {
    const uuidV7: IdentifierStyle = { identifierFormat: "uuidV7" };
    const ulid = rewriteIdentifier("01890a5d-ac96-774b-bcce-b302099a8057", uuidV7, ULID);
    expect(ulid.slice(0, 10)).toBe("01H455VB4P"); // the same 48 bits in base 32
    expect(rewriteIdentifier(ulid, ULID, uuidV7).slice(0, 13)).toBe("01890a5d-ac96");
});

test.each(["", "user-1"])("keeps %j, which is no ID", (text) => {
    expect(rewriteIdentifier(text, {}, ULID)).toBe(text);
});

test("keeps an ID that has the new format already", () => {
    expect(rewriteIdentifier("01ARZ3NDEKTSV4RRFFQ69G5FAV", {}, ULID)).toBe("01ARZ3NDEKTSV4RRFFQ69G5FAV");
});

test("describes a style with an example that fits it", () => {
    expect(describeIdentifier(ULID)).toBe("a ULID, such as 01ARZ3NDEKTSV4RRFFQ69G5FAV");
    for (const style of STYLES) {
        expect(isIdentifier(describeIdentifier(style).split(" such as ")[1], style)).toBe(true);
    }
});
