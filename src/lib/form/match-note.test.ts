import { expect, test } from "vitest";
import { buildMatchNote } from "./match-note";

test.each([
    [1, false, [], ""],
    [1, false, ["price"], "lacks price"],
    [1, true, [], "1 item"],
    [12, true, ["price", "size > cm"], "12 items, some lack price and size > cm"],
    [3, false, ["a", "b", "c"], "3 places, some lack 3 fields"],
])("describes %i values, whole list %s, without %j", (count, isWholeList, missingNames, note) => {
    expect(buildMatchNote({ id: 1, count, isWholeList, missingNames })).toBe(note);
});
