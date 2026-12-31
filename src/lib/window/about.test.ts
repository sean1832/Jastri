import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { version } from "../../../package.json";
import { buildAboutText, buildIssueText, readAboutRows } from "./about";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

const INFO = {
    system: "Windows 11, build 26100",
    architecture: "x86_64",
    webViewVersion: "143.0.3650.96",
    tauriVersion: "2.13.1",
};

test("copies the version and the system", async () => {
    mockIPC((command) => (command === "read_system_info" ? INFO : null));
    expect(buildAboutText(await readAboutRows())).toBe(
        [
            "About Jastri",
            `Version: ${version}`,
            "System: Windows 11, build 26100, x86_64",
            "Web view: 143.0.3650.96",
            "Runtime: Tauri 2.13.1",
        ].join("\n"),
    );
});

test("says so when the version of the web view is unknown", async () => {
    mockIPC(() => ({ ...INFO, webViewVersion: null }));
    expect(await readAboutRows()).toContainEqual({ label: "Web view", value: "unknown" });
});

test("still has the version when the system cannot be read", async () => {
    mockIPC(() => Promise.reject("command read_system_info not found"));
    expect(await readAboutRows()).toEqual([{ label: "Version", value: version }]);
});

test("puts the system at the end of a new issue", () => {
    const text = buildIssueText([{ label: "Version", value: "0.1.0" }]);
    expect(text).toMatch(/^### What happened\n/);
    expect(text).toMatch(/### System\n\n```\nAbout Jastri\nVersion: 0\.1\.0\n```\n$/);
});
