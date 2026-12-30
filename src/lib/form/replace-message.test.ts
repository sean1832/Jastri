import { expect, test } from "vitest";
import { buildReplaceMessage } from "./replace-message";

test("tells how many results changed", () => {
    const none = { skippedKeyCount: 0, skippedValueCount: 0 };
    expect(buildReplaceMessage({ replacedCount: 40, ...none })).toBe("Replaced 40 results.");
    expect(buildReplaceMessage({ replacedCount: 1, ...none })).toBe("Replaced 1 result.");
});

test("tells why keys and values stayed as they are", () => {
    expect(buildReplaceMessage({ replacedCount: 3, skippedKeyCount: 2, skippedValueCount: 1 })).toBe(
        "Replaced 3 results. Skipped 2 keys, as the new key is taken or blank. " +
            "Skipped 1 value, as the new text does not fit the type.",
    );
    expect(buildReplaceMessage({ replacedCount: 0, skippedKeyCount: 1, skippedValueCount: 0 })).toBe(
        "Nothing was replaced. Skipped 1 key, as the new key is taken or blank.",
    );
});
