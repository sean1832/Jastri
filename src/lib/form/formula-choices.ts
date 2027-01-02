import { insertBracket, pickedCompletion, startCompletion } from "@codemirror/autocomplete";
import type { Completion } from "@codemirror/autocomplete";
import type { EditorState } from "@codemirror/state";
import type { EditorView } from "@codemirror/view";
import type { FormulaField } from "../document/results";
import { writeKey, writeText } from "../formula/tokens";

/** One line in the list of what can come next. */
export interface Choice {
    /** Text in the list. An item has what goes between the brackets. */
    readonly name: string;
    /** Value of a field, the parameters of a function, or the other values of an item. Empty for an option. */
    readonly detail: string;
    /** An option is a text, one that a Choice field offers or one of the items in a list. */
    readonly kind: "field" | "self" | "function" | "option" | "value" | "item";
    readonly icon: IconName;
    /** Sign that the name needs to be of use. Undefined for none. */
    readonly follower?: "(" | "." | "[" | ":";
    /** Item that the choice completes. Undefined for a choice after which more must come between the brackets. */
    readonly item?: ChosenItem;
}

/** Item whose brackets a choice fills. */
export interface ChosenItem {
    /** Offset after the part that the choice takes the place of. The closing bracket comes next, if it is there. */
    readonly end: number;
    /** Whether a field of the item can come after the bracket. */
    readonly hasFields: boolean;
}

/** Icon of a choice. */
export type IconName = FormulaField["kind"] | "function";

/** Part of the text that a picked choice takes the place of, with the choices. */
export interface Offer {
    readonly start: number;
    readonly end: number;
    readonly query: string;
    readonly choices: readonly Choice[];
}

const FIELD_AFTER_ITEM = /^\.(?:\{(?:[^}\r\n]|\}\})*\}|[\p{L}_][\p{L}\p{N}_]*)?/u;

// the icons of the field types and "square-function" of Lucide, https://lucide.dev. The list is no Svelte component, so it
// draws them itself
const ICON_PATHS: Readonly<Record<IconName, string>> = {
    number: "M4 9h16M4 15h16M10 3 8 21M16 3l-2 18",
    boolean: "M9 5h6a7 7 0 0 1 0 14H9A7 7 0 0 1 9 5M6 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0",
    text: "M12 4v16M4 7V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v2M9 20h6",
    object: "M8 3H7a2 2 0 0 0-2 2v5a2 2 0 0 1-2 2 2 2 0 0 1 2 2v5c0 1.1.9 2 2 2h1M16 21h1a2 2 0 0 0 2-2v-5c0-1.1.9-2 2-2a2 2 0 0 1-2-2V5a2 2 0 0 0-2-2h-1",
    list: "M3 5h.01M3 12h.01M3 19h.01M8 5h13M8 12h13M8 19h13",
    blank: "M2 12a10 10 0 1 0 20 0a10 10 0 1 0-20 0M9 15l6-6",
    function:
        "M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M9 17c2 0 2.8-1 2.8-2.8V10c0-2 1-3.3 3.2-3M9 11.2h5.7",
};

/**
 * Line of the list as the editor needs it.
 *
 * @param choice - Choice to show.
 * @param offer - Offer that it is from.
 * @returns Line that writes the choice into the text when it is picked.
 */
export function buildOption(choice: Choice, { start, end }: Offer): Completion {
    return {
        label: choice.name,
        detail: choice.detail,
        type: `${choice.kind} ${choice.icon}`,
        apply(view, completion) {
            if (choice.item === undefined) {
                insertName(view, completion, choice, start, end);
            } else {
                insertItem(view, completion, writeName(choice), start, choice.item);
            }
        },
    };
}

/**
 * Whether a choice would change nothing, as the text has it already.
 *
 * @param choice - Choice to compare.
 * @param state - State of the editor.
 * @param offer - Offer that it is from.
 * @returns Whether the whole name and the sign after it are there. False for one that completes an item.
 */
export function isWritten(choice: Choice, state: EditorState, { start, end }: Offer): boolean {
    const isWholeName = writeName(choice) === state.sliceDoc(start, end);
    return isWholeName && choice.item === undefined && findFollower(choice, state, end) === null;
}

function insertName(view: EditorView, completion: Completion, choice: Choice, start: number, end: number): void {
    const insert = writeName(choice);
    const caret = start + insert.length;
    const named = view.state.update({
        changes: { from: start, to: end, insert },
        selection: { anchor: caret },
        annotations: pickedCompletion.of(completion),
        userEvent: "input.complete",
        scrollIntoView: true,
    });
    const follower = findFollower(choice, named.state, caret);
    if (follower === null) {
        view.dispatch(named);
        return;
    }
    const followed =
        insertBracket(named.state, follower) ?? // typing the other half then steps over it
        named.state.update(named.state.replaceSelection(follower === ":" ? ": " : follower));
    view.dispatch([named, followed]);
    startCompletion(view);
}

// the caret goes past the closing bracket. A field that is there already stays, as only the item changes
function insertItem(
    view: EditorView,
    completion: Completion,
    insert: string,
    start: number,
    { end, hasFields }: ChosenItem,
): void {
    const rest = view.state.sliceDoc(end);
    const afterItem = rest.startsWith("]") ? rest.slice(1) : rest;
    const field = FIELD_AFTER_ITEM.exec(afterItem)?.[0];
    const needsField = field === undefined && hasFields;
    const inserted = `${insert}]${field ?? ""}${needsField ? "." : ""}`;
    view.dispatch({
        changes: { from: start, to: end + rest.length - afterItem.length + (field?.length ?? 0), insert: inserted },
        selection: { anchor: start + inserted.length },
        annotations: pickedCompletion.of(completion),
        userEvent: "input.complete",
        scrollIntoView: true,
    });
    if (needsField) {
        startCompletion(view);
    }
}

// null when the sign is there already
function findFollower({ follower }: Choice, state: EditorState, end: number): string | null {
    return follower === undefined || state.sliceDoc(end, end + 1) === follower ? null : follower;
}

function writeName({ name, kind }: Choice): string {
    switch (kind) {
        case "field":
            return writeKey(name);
        case "option":
            return writeText(name);
        case "self":
        case "function":
        case "value":
        case "item":
            return name;
        default:
            return kind satisfies never;
    }
}

/**
 * Start and end of the typed letters in a name, which the list shows in another color.
 *
 * @param name - Name in the list.
 * @param query - What the user typed of it.
 * @returns Two offsets. Empty when the letters are not in the name.
 */
export function findTypedPart(name: string, query: string): readonly number[] {
    const start = name.toLowerCase().indexOf(query.toLowerCase());
    return query === "" || start === -1 ? [] : [start, start + query.length];
}

/**
 * Icon of a line in the list.
 *
 * @param type - Kind and icon name, as `buildOption` writes them.
 * @returns Icon.
 */
export function buildIcon(type = ""): SVGElement {
    const [kind, iconName] = type.split(" ");
    const iconPath = Object.entries(ICON_PATHS).find(([name]) => name === iconName)?.[1];
    const namespace = "http://www.w3.org/2000/svg";
    const icon = document.createElementNS(namespace, "svg");
    const path = document.createElementNS(namespace, "path");
    path.setAttribute("d", iconPath ?? ICON_PATHS.blank);
    icon.append(path);
    const attributes = {
        class: `cm-choiceIcon cm-choiceIcon-${kind}`,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: "currentColor",
        "stroke-width": "2",
        "stroke-linecap": "round",
        "stroke-linejoin": "round",
        "aria-hidden": "true",
    };
    for (const [name, value] of Object.entries(attributes)) {
        icon.setAttribute(name, value);
    }
    return icon;
}
