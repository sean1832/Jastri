import { expect, test } from "vitest";
import { summarizeActions } from "./profile";
import type { EventTiming } from "./profile";

const KEYDOWN: EventTiming = {
    name: "keydown",
    startTime: 100,
    duration: 64,
    processingStart: 104,
    processingEnd: 106,
};
const INPUT: EventTiming = { name: "input", startTime: 107, duration: 56, processingStart: 107, processingEnd: 137 };

test("joins the events of one key press and splits its time", () => {
    expect(summarizeActions([INPUT, KEYDOWN])).toEqual([
        {
            events: "keydown+input",
            totalMilliseconds: 64,
            waitMilliseconds: 4,
            codeMilliseconds: 32,
            drawMilliseconds: 27,
        },
    ]);
});

test("keeps two key presses apart", () => {
    const next = { ...KEYDOWN, startTime: 300, processingStart: 301, processingEnd: 302 };
    expect(summarizeActions([KEYDOWN, next])).toHaveLength(2);
});

test("leaves out hovering", () => {
    expect(summarizeActions([{ ...KEYDOWN, name: "pointerenter" }])).toEqual([]);
});
