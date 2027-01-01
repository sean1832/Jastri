import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import bugReport from "../../../.github/ISSUE_TEMPLATE/bug_report.yml?raw";
import capability from "../../../src-tauri/capabilities/default.json";
import { openNewIssue, openWebPage } from "./web-page";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

test("opens the address of a field as it is", async () => {
    const urls: unknown[] = [];
    mockIPC((command, values) => {
        if (command === "plugin:opener|open_url") {
            urls.push((values as { url: string }).url);
        }
    });
    await openWebPage("https://example.com/menu?day=1");
    expect(urls).toEqual(["https://example.com/menu?day=1"]);
});

// any other scheme could start a program
test("lets the window open web addresses and show files, and nothing else", () => {
    const openers = capability.permissions.filter((permission) => JSON.stringify(permission).includes("opener:"));
    expect(openers).toEqual([
        "opener:allow-reveal-item-in-dir",
        { identifier: "opener:allow-open-url", allow: [{ url: "http://*" }, { url: "https://*" }] },
    ]);
});

test("opens the form for a bug report with the system filled in", async () => {
    const pages: URL[] = [];
    mockIPC((command, values) => {
        if (command === "plugin:opener|open_url") {
            pages.push(new URL((values as { url: string }).url));
        }
    });

    await openNewIssue("Version: 0.1.0\nSystem: Windows 11");

    const [{ pathname, searchParams }] = pages;
    expect(pathname).toBe("/sean1832/Jastri/issues/new");
    expect(searchParams.get("system")).toBe("Version: 0.1.0\nSystem: Windows 11");
    // GitHub ignores a file or a field that is not there
    expect(searchParams.get("template")).toBe("bug_report.yml");
    expect(bugReport).toContain("id: system");
});
