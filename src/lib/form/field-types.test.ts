import { expect, test } from "vitest";
import { addField } from "../document/edits";
import { readJson, writeJson } from "../document/json";
import { FIELD_TYPES, buildFirstValue } from "./field-types";

test("starts every field type with a value of its own kind", () => {
    const { root } = readJson("{}");
    const starts = FIELD_TYPES.map(({ type }) => {
        const value = buildFirstValue(type);
        expect(value.kind).toBe(type);
        return writeJson({ ...readJson("{}"), root: addField(root, root.id, 0, "a", value) }).replace(/\s/g, "");
    });
    expect(starts).toEqual(['{"a":""}', '{"a":0}', '{"a":false}', '{"a":{}}', '{"a":[]}', '{"a":null}']);
});
