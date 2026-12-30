import { expect, test } from "vitest";
import type { Template } from "../document/template";
import { findTemplateNameProblem } from "./template-name";

const DISH: Template = { key: "Dish", name: "Main dish", value: { kind: "object", id: 0, fields: [] }, shape: {} };

test("refuses a template without a name, and a name that another template has", () => {
    expect(findTemplateNameProblem("", [DISH])).toBe("Name must have a value.");
    expect(findTemplateNameProblem("Main dish", [DISH])).toBe("Name must be unique among templates.");
    expect(findTemplateNameProblem("Dish", [DISH])).toBeNull(); // only its key
});
