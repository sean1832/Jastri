import { expect, test } from "vitest";
import { splitPath } from "./path-parts";

test("splits a path from any system", () => {
    expect(splitPath("D:\\sites\\cafe\\menu.json")).toEqual({ folder: "D:\\sites\\cafe", name: "menu.json" });
    expect(splitPath("/home/sam/menu.json")).toEqual({ folder: "/home/sam", name: "menu.json" });
});

test("gives an empty folder for a name alone", () => {
    expect(splitPath("menu.json")).toEqual({ folder: "", name: "menu.json" });
});
