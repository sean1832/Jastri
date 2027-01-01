import { expect, test } from "vitest";
import { buildFileNote, buildPathStyleMessage, describeImage, getShowFileLabel } from "./file-note";

const SUBJECT = { path: "D:\\site\\cup.png", computer: null, showLabel: "Show in Explorer" };

test("names the full path that it looked for", () => {
    expect(buildFileNote("notFound", SUBJECT)).toEqual({ text: "No file at D:\\site\\cup.png.", isMistake: true });
});

test("names the other computer, and the button that connects to it", () => {
    const { text, isMistake } = buildFileNote("otherComputer", { ...SUBJECT, computer: "server" });
    expect(text).toBe(
        'No preview, as this file is on another computer (server). Jastri only connects to it when you click "Show in Explorer".',
    );
    expect(isMistake).toBe(false); // the path may be right
});

test("marks only a path that must be fixed", () => {
    const problems = ["folder", "permissionDenied", "tooLarge", "damagedImage", "unsavedFile", "other"] as const;
    expect(problems.filter((problem) => buildFileNote(problem, SUBJECT).isMistake)).toEqual([
        "folder",
        "permissionDenied",
    ]);
});

test("calls the file manager by the name that the system gives it", () => {
    expect(getShowFileLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64)")).toBe("Show in Explorer");
    expect(getShowFileLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)")).toBe("Show in Finder");
    expect(getShowFileLabel("Mozilla/5.0 (X11; Linux x86_64)")).toBe("Show in file manager");
});

test("tells the dimensions and the size of an image", () => {
    expect(describeImage(1200, 800, 245_760)).toBe("1200 x 800, 240 KB");
    expect(describeImage(16, 16, 40)).toBe("16 x 16, 1 KB");
    expect(describeImage(600, 1000, 1_887_437)).toBe("600 x 1000, 1.8 MB");
    expect(describeImage(0, 0, 2048)).toBe("2 KB");
});

test("counts the paths that changed", () => {
    expect(buildPathStyleMessage(1)).toBe("Changed 1 file path.");
    expect(buildPathStyleMessage(3)).toBe("Changed 3 file paths.");
});
