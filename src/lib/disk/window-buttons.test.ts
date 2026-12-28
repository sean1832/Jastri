import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { followMaximized } from "./window-buttons";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

test("reports whether the window is maximized at the start and after a resize", async () => {
    let isMaximized = false;
    mockWindows("main");
    mockIPC(
        (command) => {
            if (command === "plugin:window|is_maximized") {
                return isMaximized;
            }
            return undefined;
        },
        { shouldMockEvents: true },
    );
    const states: boolean[] = [];

    const stop = followMaximized((state) => states.push(state));
    await vi.waitFor(() => expect(states).toEqual([false]));
    isMaximized = true;
    await emit("tauri://resize", { width: 1920, height: 1040 });
    await vi.waitFor(() => expect(states).toEqual([false, true]));
    await stop();
    await emit("tauri://resize", { width: 1200, height: 720 });

    expect(states).toEqual([false, true]);
});
