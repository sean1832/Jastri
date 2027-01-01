import { expect, test } from "vitest";
import { buildPathStyleMessage } from "./file-note";

test("counts the paths that changed", () => {
    expect(buildPathStyleMessage(1)).toBe("Changed 1 file path.");
    expect(buildPathStyleMessage(3)).toBe("Changed 3 file paths.");
});
