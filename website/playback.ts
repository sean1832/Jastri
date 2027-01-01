import { tick } from "svelte";

/** Element of a demo, found by what is on screen. */
export interface Target {
    /** Start of the text of the row that holds it. The whole demo by default. */
    readonly row?: string;
    readonly selector: string;
    /** Start of its own text. */
    readonly text?: string;
}

/** One action of the hand. */
export type Step = Click | Typing | Slide | Drag | HandleClick;

interface Click {
    readonly kind: "click";
    readonly target: Target;
    /** Box that the app goes to after the click, with its text selected. Undefined when it stays at the target. */
    readonly focused?: Target;
}

interface Typing {
    readonly kind: "type";
    readonly target: Target;
    /** Text that takes the place of the old one. */
    readonly text: string;
}

interface Slide {
    readonly kind: "slide";
    /** Slider to drag. */
    readonly target: Target;
    readonly value: number;
}

interface Drag {
    readonly kind: "drag";
    /** Row to drag. */
    readonly row: Target;
    /** Row that it lands above. */
    readonly above: Target;
}

interface HandleClick {
    readonly kind: "click-handle";
    /** Row whose menu opens from its drag handle. */
    readonly row: Target;
}

/** Point in a demo. */
interface Place {
    readonly leftPixels: number;
    readonly topPixels: number;
}

/** Hand that a demo shows while it plays. */
export interface Hand extends Place {
    readonly isPressed: boolean;
}

/** Time that the hand takes from one place to the next. */
export const MOVE_MILLISECONDS = 650;
const PRESS_MILLISECONDS = 160;
const REST_MILLISECONDS = 450; // after each step, to see what changed
const KEY_MILLISECONDS = 90;
// for demo.css
const FOCUS_MARK = "data-focused";
const SELECTION_WIDTH = "--selection-width";
const GLIDE_FRAMES = 40;
const FRAME_MILLISECONDS = 25;
const THUMB_PIXELS = 14; // as in Slider.svelte
const HANDLE: Target = { selector: "#stage [data-handle-of]" }; // not the one on the copy of a dragged row
const HANDLE_PIXELS = 16; // as in RowDrag.svelte

/**
 * Pause that ends early with the playback.
 *
 * @param milliseconds - Length of the pause.
 * @param signal - Signal that stops the playback.
 * @throws DOMException when the playback was stopped.
 */
export function pause(milliseconds: number, signal: AbortSignal): Promise<void> {
    return new Promise((resolve, reject) => {
        signal.throwIfAborted();
        const stop = (): void => {
            clearTimeout(timer);
            reject(signal.reason);
        };
        const timer = setTimeout(() => {
            signal.removeEventListener("abort", stop);
            resolve();
        }, milliseconds);
        signal.addEventListener("abort", stop, { once: true });
    });
}

/**
 * Play steps one after the other, as a visitor would do them.
 *
 * @param steps - Steps to play.
 * @param onMove - Receives each new place of the hand.
 * @param signal - Signal that stops the playback.
 * @throws DOMException when the playback was stopped.
 * @throws Error when a target is not on screen.
 */
export async function play(steps: readonly Step[], onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    try {
        for (const step of steps) {
            await playStep(step, onMove, signal);
            await pause(REST_MILLISECONDS, signal);
        }
    } finally {
        clearFocus();
    }
}

async function playStep(step: Step, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    switch (step.kind) {
        case "click":
            await press(step.target, onMove, signal);
            if (step.focused !== undefined) {
                await pause(FRAME_MILLISECONDS, signal); // its row may open first
                moveFocus(findElement(step.focused));
            }
            break;
        case "type":
            if (findElement(step.target).hasAttribute(FOCUS_MARK)) {
                await follow(findInput(step.target), onMove, signal);
            } else {
                await press(step.target, onMove, signal);
            }
            await typeText(step, signal);
            break;
        case "slide":
            await slide(step, onMove, signal);
            break;
        case "drag":
            await drag(step, onMove, signal);
            break;
        case "click-handle":
            await clickHandle(step, onMove, signal);
            break;
        default:
            step satisfies never;
    }
}

async function press(target: Target, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    const place = findCenter(findElement(target));
    onMove({ ...place, isPressed: false });
    await pause(MOVE_MILLISECONDS, signal);
    onMove({ ...place, isPressed: true });
    await pause(PRESS_MILLISECONDS, signal);
    onMove({ ...place, isPressed: false });
    const element = findElement(target); // may be drawn again since
    moveFocus(element);
    if (element.role === "option") {
        // bits-ui picks an option when the pointer goes up, not on a click
        element.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, cancelable: true }));
        return;
    }
    element.click();
}

// the app went to the box by itself, and a click would drop the selection. Beside the text, to leave it readable
async function follow(input: HTMLInputElement, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    const { left, top, height } = input.getBoundingClientRect();
    onMove({ leftPixels: left + measureText(input) + 30, topPixels: top + height / 2, isPressed: false });
    await pause(MOVE_MILLISECONDS, signal);
}

// the demo takes no real focus while it plays, or the page around it would lose the keyboard. The app selects the row
// from the event, and demo.css draws the rest
function moveFocus(element: HTMLElement): void {
    clearFocus();
    element.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    if (element instanceof HTMLInputElement && element.type === "text") {
        element.setAttribute(FOCUS_MARK, "");
        element.style.setProperty(SELECTION_WIDTH, `${measureText(element)}px`);
    }
}

function clearFocus(): void {
    for (const element of document.querySelectorAll<HTMLElement>(`[${FOCUS_MARK}]`)) {
        element.removeAttribute(FOCUS_MARK);
        element.style.removeProperty(SELECTION_WIDTH);
    }
}

function measureText(input: HTMLInputElement): number {
    const context = document.createElement("canvas").getContext("2d");
    if (context === null) {
        return 0;
    }
    context.font = getComputedStyle(input).font;
    return context.measureText(input.value).width;
}

async function typeText({ target, text }: Typing, signal: AbortSignal): Promise<void> {
    findElement(target).style.removeProperty(SELECTION_WIDTH); // the first letter takes the place of the old text
    for (let length = 1; length <= text.length; length += 1) {
        writeInput(target, text.slice(0, length));
        await pause(KEY_MILLISECONDS, signal);
    }
}

async function slide({ target, value }: Slide, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    const start = findInput(target).valueAsNumber;
    onMove({ ...findThumb(findInput(target)), isPressed: false });
    await pause(MOVE_MILLISECONDS, signal);
    moveFocus(findInput(target));
    await glide(signal, (fraction) => {
        writeInput(target, String(start + (value - start) * fraction));
        onMove({ ...findThumb(findInput(target)), isPressed: true });
    });
    onMove({ ...findThumb(findInput(target)), isPressed: false });
}

async function drag({ row, above }: Drag, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    const start = await moveToHandle(row, onMove, signal);
    const handle = findElement(HANDLE);
    const distancePixels = findElement(above).getBoundingClientRect().top - start.topPixels;
    onMove({ ...start, isPressed: true });
    pressHandle(handle, start);
    try {
        await pause(PRESS_MILLISECONDS, signal);
        await glide(signal, (fraction) => {
            const place = { ...start, topPixels: start.topPixels + distancePixels * fraction };
            sendPointer(handle, "pointermove", place);
            onMove({ ...place, isPressed: true });
        });
        await pause(REST_MILLISECONDS, signal); // to see the room for the row
        const end = { ...start, topPixels: start.topPixels + distancePixels };
        sendPointer(handle, "pointerup", end);
        clearFocus(); // the app moves the focus to the dropped row
        onMove({ ...end, isPressed: false });
    } finally {
        sendPointer(handle, "lostpointercapture", start); // puts the row back when the playback was stopped
    }
}

async function clickHandle({ row }: HandleClick, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<void> {
    const place = await moveToHandle(row, onMove, signal);
    const handle = findElement(HANDLE);
    onMove({ ...place, isPressed: true });
    pressHandle(handle, place);
    try {
        await pause(PRESS_MILLISECONDS, signal);
        sendPointer(handle, "pointerup", place);
        onMove({ ...place, isPressed: false });
    } finally {
        sendPointer(handle, "lostpointercapture", place); // lets go of the row when the playback was stopped
    }
}

async function moveToHandle(row: Target, onMove: (hand: Hand) => void, signal: AbortSignal): Promise<Place> {
    const rowElement = findElement(row);
    const place = findHandlePlace(rowElement);
    onMove({ ...place, isPressed: false });
    await Promise.all([pause(MOVE_MILLISECONDS, signal), hoverOnArrival(rowElement, signal)]);
    return place;
}

// the row gets its hover color and its handle when the hand that Demo.svelte draws is over it, not before
async function hoverOnArrival(row: HTMLElement, signal: AbortSignal): Promise<void> {
    while (!isHandOver(row)) {
        await pause(FRAME_MILLISECONDS, signal);
    }
    const place = findHandlePlace(row);
    sendPointer(row, "pointermove", place);
    await tick();
    sendPointer(findElement(HANDLE), "pointermove", place);
}

function isHandOver(row: HTMLElement): boolean {
    const handTop = document.getElementById("hand")?.getBoundingClientRect().top;
    const { top, bottom } = row.getBoundingClientRect();
    return handTop !== undefined && handTop >= top && handTop < bottom;
}

// the handle is left of the first element in a row, and shows only when the pointer is there
function findHandlePlace(row: HTMLElement): Place {
    const { left, top, height } = (row.firstElementChild ?? row).getBoundingClientRect();
    return { leftPixels: left - HANDLE_PIXELS / 2, topPixels: top + height / 2 };
}

// the browser captures only a real pointer, and throws for this one
function pressHandle(handle: HTMLElement, place: Place): void {
    Object.defineProperty(handle, "setPointerCapture", { configurable: true, value: () => undefined });
    sendPointer(handle, "pointerdown", place);
    Reflect.deleteProperty(handle, "setPointerCapture"); // the visitor may drag the same handle later
}

function sendPointer(element: HTMLElement, type: string, { leftPixels, topPixels }: Place): void {
    element.dispatchEvent(
        new PointerEvent(type, { bubbles: true, pointerType: "mouse", clientX: leftPixels, clientY: topPixels }),
    );
}

async function glide(signal: AbortSignal, onStep: (fraction: number) => void): Promise<void> {
    for (let frame = 1; frame <= GLIDE_FRAMES; frame += 1) {
        const fraction = frame / GLIDE_FRAMES;
        onStep(fraction * fraction * (3 - 2 * fraction)); // smoothstep, https://en.wikipedia.org/wiki/Smoothstep
        await pause(FRAME_MILLISECONDS, signal);
    }
}

function writeInput(target: Target, text: string): void {
    const input = findInput(target);
    input.value = text;
    input.dispatchEvent(new InputEvent("input", { bubbles: true }));
}

function findInput(target: Target): HTMLInputElement {
    const element = findElement(target);
    if (!(element instanceof HTMLInputElement)) {
        throw new Error(`Target "${target.selector}" must be an input.`);
    }
    return element;
}

function findElement({ row, selector, text = "" }: Target): HTMLElement {
    const scope = row === undefined ? document : findByText(document, '[id^="row-"]', row);
    const element = scope === undefined ? undefined : findByText(scope, selector, text);
    if (element === undefined) {
        throw new Error(`Target "${[row, selector, text].filter(Boolean).join(" ")}" must be on screen.`);
    }
    return element;
}

function findByText(scope: ParentNode, selector: string, text: string): HTMLElement | undefined {
    const elements = [...scope.querySelectorAll<HTMLElement>(selector)];
    return elements.find(({ textContent }) => textContent.trim().startsWith(text));
}

function findCenter(element: HTMLElement): Place {
    const { left, top, width, height } = element.getBoundingClientRect();
    const isWide = width > 120; // a hand in the middle of a box would cover its text
    return { leftPixels: left + (isWide ? 60 : width / 2), topPixels: top + height / 2 };
}

function findThumb(slider: HTMLInputElement): Place {
    const { left, top, width, height } = slider.getBoundingClientRect();
    const fraction = (slider.valueAsNumber - Number(slider.min)) / (Number(slider.max) - Number(slider.min));
    return {
        leftPixels: left + THUMB_PIXELS / 2 + fraction * (width - THUMB_PIXELS),
        topPixels: top + height / 2,
    };
}
