import cafeText from "../examples/cafe.json?raw";
import cafeSidecarText from "../examples/cafe.json.jastri?raw";
import type { FileView } from "../src/lib/window/open-file.svelte";
import dishText from "./examples/dish.json?raw";
import problemsText from "./examples/menu-with-problems.json?raw";
import problemsSidecarText from "./examples/menu-with-problems.json.jastri?raw";
import notesText from "./examples/menu-with-notes.json?raw";
import menusText from "./examples/menus.json?raw";
import venueText from "./examples/venue.json?raw";
import venueSidecarText from "./examples/venue.json.jastri?raw";
import type { Step } from "./playback";

/** File of a demo, and what is on screen when it starts. */
export interface Example {
    readonly fileName: string;
    readonly text: string;
    readonly sidecarText: string;
    readonly view: FileView;
    /** Whether only values can change, so that the feature stays in reach. */
    readonly isLocked: boolean;
    /** Whether the buttons for the view and the settings show. */
    readonly hasViewButtons: boolean;
    /** Keys and item numbers that lead to the selected value, with every object and list on the way open. */
    readonly selectedPath: readonly (string | number)[];
    readonly isSettingsOpen: boolean;
    /** Whether the search bar is open. */
    readonly isSearchOpen: boolean;
    /** Height of the problems panel, in pixels. Null while it is closed. */
    readonly problemsHeight: number | null;
    /** What plays while the demo is in the middle of the screen. Empty for a demo that waits for the visitor. */
    readonly steps: readonly Step[];
}

const CAFE: Example = {
    fileName: "cafe.json",
    text: cafeText,
    sidecarText: cafeSidecarText,
    view: "both",
    isLocked: false,
    hasViewButtons: true,
    selectedPath: [],
    isSettingsOpen: false,
    isSearchOpen: false,
    problemsHeight: null,
    steps: [],
};

const FIELD_TYPES: Example = {
    ...CAFE,
    fileName: "venue.json",
    text: venueText,
    sidecarText: venueSidecarText,
    isLocked: true,
    hasViewButtons: false,
    steps: [
        { kind: "click", target: { selector: '[aria-label="Pick a colour for color"]' } },
        { kind: "slide", target: { selector: '[aria-label="Hue"]' }, value: 205 },
        { kind: "click", target: { selector: '[aria-label="Pick a colour for color"]' } },
        { kind: "click", target: { selector: '[aria-label="Pick a date for openedOn"]' } },
        { kind: "click", target: { selector: "[data-bits-day]:not([data-outside-month])", text: "22" } },
        { kind: "slide", target: { row: "seats", selector: "input[type=range]" }, value: 80 },
    ],
};

const TEMPLATE: Example = {
    ...CAFE,
    fileName: "menu.json",
    text: dishText,
    sidecarText: "{}",
    hasViewButtons: false,
    selectedPath: ["menu", 0],
    steps: [
        { kind: "click", target: { row: "Flat white", selector: '[id^="menu-"]' } },
        { kind: "click", target: { selector: "[role=menuitem]", text: "Make template" } },
        { kind: "type", target: { selector: "#template-name" }, text: "Dish" },
        { kind: "click", target: { selector: '[aria-label="Create template"]' } },
        { kind: "click", target: { selector: "button", text: "Add item" } },
        { kind: "click", target: { selector: "[role=menuitem]", text: "Dish" } },
        { kind: "type", target: { row: "name", selector: '[id^="value-"]' }, text: "Iced tea" },
        { kind: "type", target: { row: "price", selector: '[id^="value-"]' }, text: "4.80" },
    ],
};

const LUNCH_ROWS = 'section:nth-of-type(1) div[id^="row-"]';
const DINNER_ROWS = 'section:nth-of-type(2) div[id^="row-"]';
const REARRANGE: Example = {
    ...CAFE,
    fileName: "menus.json",
    text: menusText,
    sidecarText: "{}",
    hasViewButtons: false,
    steps: [
        { kind: "click-handle", row: { selector: LUNCH_ROWS, text: "1" } },
        { kind: "click", target: { selector: "[role=menuitem]", text: "Insert item below" } },
        { kind: "click", target: { selector: "[role=menuitem]", text: "Text" } },
        { kind: "type", target: { row: "2", selector: '[id^="value-"]' }, text: "Pasta" },
        { kind: "drag", row: { selector: LUNCH_ROWS, text: "4" }, above: { selector: LUNCH_ROWS, text: "1" } },
        { kind: "drag", row: { selector: LUNCH_ROWS, text: "4" }, above: { selector: DINNER_ROWS, text: "2" } },
    ],
};

const REPLACE: Example = {
    ...CAFE,
    fileName: "menu.json",
    text: notesText,
    sidecarText: "{}",
    hasViewButtons: false,
    selectedPath: ["menu", 0],
    isSearchOpen: true,
    steps: [
        { kind: "type", target: { selector: "#search-text" }, text: "price" },
        { kind: "click", target: { selector: '[aria-label^="Search in"]' } },
        { kind: "click", target: { selector: '[role=option][data-value="keys"]' } },
        { kind: "click", target: { selector: '[aria-label="Next result"]' } },
        { kind: "click", target: { selector: '[aria-label="Next result"]' } },
        { kind: "click", target: { selector: '[aria-label="Next result"]' } },
        { kind: "click", target: { selector: '[aria-label="Toggle replace"]' } },
        { kind: "type", target: { selector: "#replace-text" }, text: "cost" },
        { kind: "click", target: { selector: '[aria-label="Replace all"]' } },
    ],
};

const RULES: Example = {
    ...CAFE,
    fileName: "menu.json",
    text: problemsText,
    sidecarText: problemsSidecarText,
    view: "form",
    hasViewButtons: false,
    isSettingsOpen: true,
    problemsHeight: 126,
    steps: [
        {
            kind: "click",
            target: { selector: "#problems button[data-line]" },
            focused: { row: "name", selector: '[id^="value-"]' },
        },
        { kind: "type", target: { row: "name", selector: '[id^="value-"]' }, text: "Flat white" },
        {
            kind: "click",
            target: { selector: "#problems button[data-line]" }, // the next one is first now
            focused: { row: "price", selector: '[id^="value-"]' },
        },
        { kind: "type", target: { row: "price", selector: '[id^="value-"]' }, text: "6.00" },
        { kind: "type", target: { selector: 'aside [id$="-maximum"]' }, text: "20" },
        { kind: "click", target: { selector: "aside label", text: "Show as slider" } },
        { kind: "type", target: { selector: 'aside [id$="-step"]' }, text: "0.1" },
        { kind: "slide", target: { row: "price", selector: "input[type=range]" }, value: 12.5 },
    ],
};

/**
 * Example of a demo.
 *
 * @param name - Name in the address of the demo. Null for the one at the top of the page.
 * @returns Example, the cafe for an unknown name.
 */
export function findExample(name: string | null): Example {
    switch (name) {
        case "field-types":
            return FIELD_TYPES;
        case "template":
            return TEMPLATE;
        case "rearrange":
            return REARRANGE;
        case "replace":
            return REPLACE;
        case "rules":
            return RULES;
        default:
            return CAFE;
    }
}
