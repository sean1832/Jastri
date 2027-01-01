import { expect, test } from "vitest";
import {
    findFileName,
    findImageType,
    findOtherComputer,
    isFullPath,
    moveFilePath,
    resolveFilePath,
    restyleFilePath,
} from "./file-path-text";

test.each([
    ["D:\\site\\cup.png", true],
    ["d:/site/cup.png", true],
    ["/home/ana/cup.png", true],
    ["\\\\server\\photos\\cup.png", true],
    ["images/cup.png", false],
    ["../cup.png", false],
    ["C:cup.png", false],
    ["", false],
])("tells whether %j is a full path", (text, expected) => {
    expect(isFullPath(text)).toBe(expected);
});

test.each([
    ["images/cup.png", "D:\\site", "D:\\site\\images\\cup.png"],
    ["images\\cup.png", "D:\\site", "D:\\site\\images\\cup.png"],
    ["../cup.png", "D:\\site\\data", "D:\\site\\cup.png"],
    ["../../../cup.png", "D:\\site", "D:\\cup.png"],
    ["cup.png", "D:", "D:\\cup.png"],
    ["/images/cup.png", "D:\\site", "D:\\images\\cup.png"],
    ["E:/photos/./cup.png", "D:\\site", "E:\\photos\\cup.png"],
    ["images/cup.png", "/home/ana", "/home/ana/images/cup.png"],
    ["a\\b.png", "/home/ana", "/home/ana/a\\b.png"],
    ["cup.png", "/", "/cup.png"],
    ["cup.png", "\\\\server\\photos\\menu", "\\\\server\\photos\\menu\\cup.png"],
    ["../../../cup.png", "\\\\server\\photos\\menu", "\\\\server\\photos\\cup.png"],
    ["//server/photos/cup.png", "D:\\site", "\\\\server\\photos\\cup.png"],
])("resolves %j from %j", (text, folder, expected) => {
    expect(resolveFilePath(text, folder)).toBe(expected);
});

test("resolves only a full path while the JSON file was never saved", () => {
    expect(resolveFilePath("images/cup.png", null)).toBeNull();
    expect(resolveFilePath("D:\\site\\cup.png", null)).toBe("D:\\site\\cup.png");
});

test.each([
    ["D:\\site\\images\\cup.png", "D:\\site", "images/cup.png"],
    ["d:\\Site\\images\\cup.png", "D:\\site", "images/cup.png"],
    ["D:\\photos\\cup.png", "D:\\site\\data", "../../photos/cup.png"],
    ["/home/ana/cup.png", "/home/ana/site", "../cup.png"],
    ["/home/Ana/cup.png", "/home/ana", "../Ana/cup.png"],
    ["\\\\server\\photos\\cup.png", "\\\\Server\\photos\\menu", "../cup.png"],
])("writes %j as a relative path from %j and back", (path, folder, expected) => {
    expect(restyleFilePath(path, folder, {})).toBe(expected);
    const back = restyleFilePath(expected, folder, { isFullPath: true });
    expect(back.toLowerCase()).toBe(path.toLowerCase());
});

test("keeps a path that has no other form, or has the style already", () => {
    expect(restyleFilePath("E:\\cup.png", "D:\\site", {})).toBe("E:\\cup.png"); // other drive
    expect(restyleFilePath("\\\\server\\photos\\cup.png", "D:\\site", {})).toBe("\\\\server\\photos\\cup.png");
    expect(restyleFilePath("D:\\site\\cup.png", null, {})).toBe("D:\\site\\cup.png"); // never saved
    expect(restyleFilePath("cup.png", null, { isFullPath: true })).toBe("cup.png");
    expect(restyleFilePath("D:/site/cup.png", "D:\\site", { isFullPath: true })).toBe("D:/site/cup.png");
    expect(restyleFilePath("", "D:\\site", { isFullPath: true })).toBe("");
});

test("leads to the same file from another folder", () => {
    expect(moveFilePath("images/cup.png", "D:\\site", "D:\\site\\old")).toBe("../images/cup.png");
    expect(moveFilePath("images/cup.png", "D:\\site", "E:\\copy")).toBe("D:\\site\\images\\cup.png");
    expect(moveFilePath("D:\\cup.png", "D:\\site", "D:\\copy")).toBe("D:\\cup.png");
    expect(moveFilePath("", "D:\\site", "D:\\copy")).toBe("");
});

test.each([
    ["\\\\server\\photos\\cup.png", "D:\\site", "server"],
    ["\\\\server\\photos\\cup.png", null, "server"],
    ["//server/photos/cup.png", "/home/ana", "server"],
    ["\\\\server\\other\\cup.png", "\\\\server\\photos", "server"],
    ["\\\\server", "D:\\site", "server"],
    ["\\\\SERVER\\photos\\cup.png", "\\\\server\\photos\\menu", null],
    ["D:\\site\\cup.png", "D:\\site", null],
    ["/home/ana/cup.png", "/home/ana", null],
])("names the other computer of %j for a file in %j", (path, folder, expected) => {
    expect(findOtherComputer(path, folder)).toBe(expected);
});

test("tells an image by the ending of its name", () => {
    expect(findImageType("images/cup.PNG")).toBe("image/png");
    expect(findImageType("D:\\images\\cup.final.jpg")).toBe("image/jpeg");
    expect(findImageType("images.png/menu")).toBeNull();
    expect(findImageType("png")).toBeNull();
    expect(findImageType("menu.pdf")).toBeNull();
});

test("takes the name from the end of a path", () => {
    expect(findFileName("images/cup.png")).toBe("cup.png");
    expect(findFileName("D:\\images\\cup.png")).toBe("cup.png");
    expect(findFileName("images/")).toBe("");
});
