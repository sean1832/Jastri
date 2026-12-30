import { expect, test } from "vitest";
import { buildUuid, isUuid, isUuidStart } from "./uuid";

test("makes a different UUID of version 4 each time", () => {
    const uuids = Array.from({ length: 200 }, () => buildUuid());
    expect(new Set(uuids).size).toBe(200);
    for (const uuid of uuids) {
        expect(uuid).toMatch(/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/);
    }
});

test.each([
    "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70",
    "0B9D3C5E-7A41-4F26-9C8D-2E6F1A3B5C70",
    "01890a5d-ac96-774b-bcce-b302099a8057",
    "00000000-0000-0000-0000-000000000000",
])("takes %s for a UUID", (text) => {
    expect(isUuid(text)).toBe(true);
});

test.each([
    "",
    "42",
    "0b9d3c5e7a414f269c8d2e6f1a3b5c70",
    "{0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70}",
    "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7",
    "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c701",
    "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7g",
    "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70\n",
])("does not take %j for a UUID", (text) => {
    expect(isUuid(text)).toBe(false);
});

test.each(["", "0b9d", "0b9d3c5e", "0b9d3c5e-", "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c7"])(
    "takes %j for the start",
    (text) => {
        expect(isUuidStart(text)).toBe(true);
    },
);

test.each(["user-1", "0b9d3c5e7", "0b9d3c5e-7a41-4f26-9c8d-2e6f1a3b5c70"])("does not take %j for the start", (text) => {
    expect(isUuidStart(text)).toBe(false);
});
