import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import bugReport from "../../../.github/ISSUE_TEMPLATE/bug_report.yml?raw";
import { openNewIssue } from "./web-page";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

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
