import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC, mockWindows } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { followFileDrop } from "./file-drop";

vi.stubGlobal("window", globalThis); // Tauri keeps its calls on window, which Node lacks
afterEach(clearMocks);

test("reports files over the window and then their paths", async () => {
    mockWindows("main");
    mockIPC(() => undefined, { shouldMockEvents: true });
    const changes: unknown[] = [];
    const stop = followFileDrop({
        onHover: (isOver) => changes.push(isOver),
        onDrop: (paths) => changes.push(paths),
    });
    await vi.waitFor(async () => {
        await emit("tauri://drag-leave"); // Tauri adds this listener last
        expect(changes).toContain(false);
    });
    changes.length = 0;

    await emit("tauri://drag-enter", { paths: ["menu.json"], position: { x: 0, y: 0 } });
    await emit("tauri://drag-drop", { paths: ["menu.json"], position: { x: 0, y: 0 } });
    await stop();
    await emit("tauri://drag-leave");

    expect(changes).toEqual([true, false, ["menu.json"]]);
});
