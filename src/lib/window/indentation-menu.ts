import type { MenuGroups } from "../controls/MenuEntries.svelte";
import type { JsonFile } from "../document/json";
import { hasComments, isOnOneLine } from "../document/spacing";

interface IndentationChoice {
    readonly label: string;
    readonly indentation: string;
}

// no tabs, as every program shows them with another width
const CHOICES: readonly IndentationChoice[] = [
    { label: "2 spaces", indentation: "  " },
    { label: "4 spaces", indentation: "    " },
    { label: "No indentation", indentation: "" },
];

/** What the menu shows and does. */
export interface IndentationMenuOptions {
    readonly file: JsonFile;
    /** Receives the spaces of one level, empty for none. */
    readonly onIndent: (indentation: string) => void;
    readonly onMinify: () => void;
}

/**
 * Menu for the indentation of a file.
 *
 * @param options - What the menu shows and does.
 * @returns Indentations, with a check mark at that of the file, and Minify. A file on one line has no check mark.
 */
export function buildIndentationMenu({ file, onIndent, onMinify }: IndentationMenuOptions): MenuGroups {
    const isMinified = isOnOneLine(file);
    const choices = CHOICES.map(({ label, indentation }) => ({
        label,
        isChecked: !isMinified && indentation === file.indentation,
        onSelect: () => onIndent(indentation),
    }));
    const warning = hasComments(file) ? "Removes comments" : undefined;
    return [choices, [{ label: "Minify", warning, onSelect: onMinify }]];
}
