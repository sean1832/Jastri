import { expect, test } from "vitest";
import { findFolderHint, isSamePath, splitPath } from "./path-parts";

test("splits a path from any system", () => {
    expect(splitPath("D:\\sites\\cafe\\menu.json")).toEqual({ folder: "D:\\sites\\cafe", name: "menu.json" });
    expect(splitPath("/home/sam/menu.json")).toEqual({ folder: "/home/sam", name: "menu.json" });
});

test("gives an empty folder for a name alone", () => {
    expect(splitPath("menu.json")).toEqual({ folder: "", name: "menu.json" });
});

test("ignores the case of a Windows path only", () => {
    expect(isSamePath("D:\\Cafe\\menu.json", "d:\\cafe\\Menu.json")).toBe(true);
    expect(isSamePath("\\\\server\\menu.json", "\\\\SERVER\\menu.json")).toBe(true);
    expect(isSamePath("/home/sam/menu.json", "/home/sam/Menu.json")).toBe(false);
    expect(isSamePath("D:\\a.json", "D:\\b.json")).toBe(false);
});

test("gives no folder hint for a name that only one file has", () => {
    expect(findFolderHint("D:\\cafe\\menu.json", ["D:\\cafe\\site.json"])).toBe("");
});

test("tells files with the same name apart by the fewest folders", () => {
    expect(findFolderHint("D:\\cafe\\menu.json", ["D:\\bar\\menu.json"])).toBe("cafe");
    expect(findFolderHint("/sites/cafe/data/menu.json", ["/sites/bar/data/menu.json"])).toBe("cafe/data");
    expect(findFolderHint("/data/menu.json", ["/old/data/menu.json"])).toBe("/data");
});
