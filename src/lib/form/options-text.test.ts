import { expect, test } from "vitest";
import { readOptions } from "./options-text";

test.each([
    ["light\ndark", ["light", "dark"]],
    ["light\r\n  dark \n\nlight\n", ["light", "dark"]],
    ["light blue, dark", ["light blue, dark"]],
    ["", undefined],
    [" \n", undefined],
])("reads the options of %j", (text, options) => {
    expect(readOptions(text)).toEqual(options);
});
