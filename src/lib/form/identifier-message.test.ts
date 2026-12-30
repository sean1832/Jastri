import { expect, test } from "vitest";
import { buildIdentifierMessage } from "./identifier-message";

test.each([
    [1, 0, "Changed 1 ID."],
    [3, 0, "Changed 3 IDs."],
    [1, 2, "Changed 1 ID, and 2 links to it."],
    [3, 1, "Changed 3 IDs, and 1 link to them."],
])("tells that %i IDs and %i links changed", (changedCount, linkCount, message) => {
    expect(buildIdentifierMessage({ changedCount, linkCount })).toBe(message);
});
