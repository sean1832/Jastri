import { indentService } from "@codemirror/language";
import type { IndentContext } from "@codemirror/language";

const OPENING_BRACKET = /[[{]\s*(?:\/\/.*)?$/; // at the end of a line, a comment may follow
const CLOSING_BRACKET = /^\s*[\]}]/;

/** Indentation of a new line, and of a line that starts with a closing bracket. */
export const jsonIndentation = indentService.of((context, position) => {
    const { doc } = context.state;
    const line = doc.lineAt(position);
    if (context.simulatedBreak === position) {
        const lineAbove = line.text.slice(0, position - line.from);
        return findIndentation(context, lineAbove);
    }
    if (!CLOSING_BRACKET.test(line.text)) {
        return undefined; // stays as it is
    }
    let number = line.number - 1;
    while (number > 0 && doc.line(number).text.trim() === "") {
        number -= 1;
    }
    const lineAbove = number === 0 ? "" : doc.line(number).text;
    return Math.max(0, findIndentation(context, lineAbove) - context.unit);
});

// columns of a line inside the brackets that are open at the end of the line above
function findIndentation(context: IndentContext, lineAbove: string): number {
    const indentation = context.countColumn(lineAbove, lineAbove.search(/\S|$/));
    return OPENING_BRACKET.test(lineAbove) ? indentation + context.unit : indentation;
}
