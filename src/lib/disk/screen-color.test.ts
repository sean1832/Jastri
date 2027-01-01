import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { canPickScreenColor, pickScreenColor } from "./screen-color";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(() => {
    clearMocks();
    vi.stubGlobal("EyeDropper", undefined);
    vi.stubGlobal("isTauri", undefined);
});

function stubEyeDropper(open: () => Promise<{ sRGBHex: string }>): void {
    vi.stubGlobal(
        "EyeDropper",
        class {
            readonly open = open;
        },
    );
}

test("takes the color from the eyedropper of the browser where there is one", async () => {
    const commands: string[] = [];
    mockIPC((command) => commands.push(command));
    stubEyeDropper(async () => ({ sRGBHex: "#3994bc" }));

    expect(await pickScreenColor()).toBe("#3994bc");
    expect(commands).toEqual([]);
});

test("asks the system for the color where the browser has no eyedropper", async () => {
    mockIPC((command) => (command === "pick_screen_color" ? "#3994bc" : undefined));
    expect(await pickScreenColor()).toBe("#3994bc");
});

test("gives no color when the user cancels", async () => {
    mockIPC(() => null);
    expect(await pickScreenColor()).toBeNull();

    stubEyeDropper(() => Promise.reject(new DOMException("The user canceled the selection.", "AbortError")));
    expect(await pickScreenColor()).toBeNull();
});

test("passes on a failure that is no cancel", async () => {
    stubEyeDropper(() => Promise.reject(new DOMException("Already open.", "InvalidStateError")));
    await expect(pickScreenColor()).rejects.toThrow("Already open.");
});

test("offers the eyedropper in the app, and in a browser that has one", () => {
    expect(canPickScreenColor()).toBe(false);
    vi.stubGlobal("isTauri", true);
    expect(canPickScreenColor()).toBe(true);
    vi.stubGlobal("isTauri", undefined);
    stubEyeDropper(async () => ({ sRGBHex: "#000000" }));
    expect(canPickScreenColor()).toBe(true);
});
