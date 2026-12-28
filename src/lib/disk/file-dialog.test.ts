import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { chooseOpenPaths, chooseSavePath } from "./file-dialog";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

test("gives no path when the user cancels", async () => {
    mockIPC(() => null);
    expect(await chooseOpenPaths()).toEqual([]);
    expect(await chooseSavePath("menu.json")).toBeNull();
});

test("lets the user open several files", async () => {
    mockIPC((_command, values) => {
        expect(values).toEqual({ options: { multiple: true, directory: false } });
        return ["a.json", "b.json"];
    });
    expect(await chooseOpenPaths()).toEqual(["a.json", "b.json"]);
});

test("suggests JSON only for a file that ends in .json", async () => {
    const options: unknown[] = [];
    mockIPC((_command, values) => {
        options.push(values);
        return "chosen";
    });

    await chooseSavePath("menu.JSON");
    await chooseSavePath("site.webmanifest");

    expect(options).toEqual([
        {
            options: {
                defaultPath: "menu.JSON",
                filters: [{ name: "JSON", extensions: ["json"] }],
            },
        },
        { options: { defaultPath: "site.webmanifest" } },
    ]);
});
