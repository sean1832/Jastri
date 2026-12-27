// Not for the release build. Call these behind `import.meta.env.MODE !== "production"`, which leaves them out.

const ACTION_MILLISECONDS_MIN = 16; // one frame, the shortest the web view reports
const STEP_MILLISECONDS_MIN = 1;
const ROUNDING_MILLISECONDS = 8; // the web view rounds the end of an event
const ACTION_EVENTS = ["keydown", "input", "click"];

/** Part of an event timing entry that the summary needs. Times are in milliseconds since the start of the app. */
export type EventTiming = Pick<
    PerformanceEventTiming,
    "name" | "startTime" | "duration" | "processingStart" | "processingEnd"
>;

/** Time from one key press or click until its result is on screen. */
export interface ActionTiming {
    /** Events of the action, such as `keydown+input`. */
    readonly events: string;
    readonly totalMilliseconds: number;
    /** Time before the app could react, since it was busy. */
    readonly waitMilliseconds: number;
    /** Time in the code of the app. */
    readonly codeMilliseconds: number;
    /** Time of the web view for layout and paint. */
    readonly drawMilliseconds: number;
}

let isOn = false;

/** Start printing slow actions and steps to the console. */
export function startProfile(): void {
    isOn = true;
    if (!PerformanceObserver.supportedEntryTypes.includes("event")) {
        console.info("profile actions=unsupported");
        return;
    }
    const observer = new PerformanceObserver((list) => {
        // safe, only entries of type "event" are observed
        for (const action of summarizeActions(list.getEntries() as PerformanceEventTiming[])) {
            printAction(action);
        }
    });
    // TypeScript does not know the threshold, https://developer.mozilla.org/docs/Web/API/PerformanceObserver/observe
    const options: PerformanceObserverInit & { durationThreshold: number } = {
        type: "event",
        durationThreshold: ACTION_MILLISECONDS_MIN,
    };
    observer.observe(options);
}

/**
 * Timer for one step, such as reading JSON.
 *
 * @param step - Name to print.
 * @returns Function that stops the timer and prints the time. Steps under 1 ms are not printed.
 */
export function startTimer(step: string): () => void {
    const startedAt = performance.now();
    return () => {
        const milliseconds = performance.now() - startedAt;
        if (isOn && milliseconds >= STEP_MILLISECONDS_MIN) {
            console.info(`profile step="${step}" ms=${milliseconds.toFixed(1)}`);
        }
    };
}

/**
 * Stop a timer once the current changes are on screen.
 *
 * @param stop - Function from `startTimer`.
 */
export function stopAfterPaint(stop: () => void): void {
    requestAnimationFrame(() => {
        setTimeout(stop); // a frame callback runs before the paint, a timeout after it
    });
}

/**
 * Actions behind a batch of event timings. One key press gives several events that end with the same paint.
 *
 * @param events - Event timings from the web view.
 * @returns One timing per key press or click. Other events, such as hovering, are left out.
 */
export function summarizeActions(events: readonly EventTiming[]): ActionTiming[] {
    const actionEvents = events.filter((event) => ACTION_EVENTS.includes(event.name));
    const groups: EventTiming[][] = [];
    for (const event of actionEvents.toSorted((first, second) => first.startTime - second.startTime)) {
        const group = groups.at(-1);
        if (group !== undefined && Math.abs(findEnd(group[0]) - findEnd(event)) <= ROUNDING_MILLISECONDS) {
            group.push(event);
            continue;
        }
        groups.push([event]);
    }
    return groups.map((group) => buildAction(group));
}

function buildAction(events: readonly EventTiming[]): ActionTiming {
    const [first] = events;
    const last = events[events.length - 1];
    let codeMilliseconds = 0;
    for (const event of events) {
        codeMilliseconds += event.processingEnd - event.processingStart;
    }
    const endedAt = Math.max(...events.map((event) => findEnd(event)));
    return {
        events: events.map((event) => event.name).join("+"),
        totalMilliseconds: endedAt - first.startTime,
        waitMilliseconds: first.processingStart - first.startTime,
        codeMilliseconds,
        drawMilliseconds: Math.max(0, endedAt - last.processingEnd), // the end is rounded, the code is not
    };
}

function findEnd(event: EventTiming): number {
    return event.startTime + event.duration;
}

function printAction(action: ActionTiming): void {
    const total = action.totalMilliseconds.toFixed(0);
    const wait = action.waitMilliseconds.toFixed(0);
    const code = action.codeMilliseconds.toFixed(0);
    const draw = action.drawMilliseconds.toFixed(0);
    console.info(`profile action=${action.events} total_ms=${total} wait_ms=${wait} code_ms=${code} draw_ms=${draw}`);
}
