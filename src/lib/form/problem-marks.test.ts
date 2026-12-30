import { expect, test } from "vitest";
import { buildProblemMarks } from "./problem-marks";

test("marks the objects and lists around each problem, and the repeated values", () => {
    const marks = buildProblemMarks([
        { message: "price must be 1 or more.", valueId: 4, containerIds: [1, 2] },
        { message: "code must be unique in its list.", valueId: 5, isRepeatedValue: true, containerIds: [1, 3] },
        { message: "name must be filled in.", missingKey: "name", containerIds: [1, 3] },
    ]);
    expect([...marks.holderIds]).toEqual([1, 2, 3]);
    expect([...marks.repeatMessages]).toEqual([[5, "code must be unique in its list."]]);
});
