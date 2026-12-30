import { StreamLanguage } from "@codemirror/language";
import type { StreamParser, StringStream } from "@codemirror/language";

/** What the text before a place says about it. */
interface TokenState {
    /** Whether the place is inside a block comment. */
    isInComment: boolean;
}

const STRING = /^"(?:[^"\\]|\\.)*"?/; // the closing quote is missing while the text is typed
const COLON = /^(?:\s|\/\*.*?\*\/)*:/;
const NUMBER = /^-?\d[\d.eE+-]*/;
const WORD = /^\w+/;

const jsonParser: StreamParser<TokenState> = {
    name: "json",
    startState: () => ({ isInComment: false }),
    token: readToken,
    languageData: {
        commentTokens: { line: "//", block: { open: "/*", close: "*/" } },
        indentOnInput: /^\s*[\]}]$/, // a closing bracket on a new line
    },
};

/** JSON with comments and trailing commas. It only finds colors, `readJson` finds mistakes. */
export const jsonLanguage = StreamLanguage.define(jsonParser);

// takes one token from the stream, and gives the name of its highlighting tag. Null for plain text
function readToken(stream: StringStream, state: TokenState): string | null {
    if (state.isInComment || stream.match("/*")) {
        state.isInComment = !skipPast(stream, "*/");
        return "comment";
    }
    if (stream.eatSpace()) {
        return null;
    }
    if (stream.match("//")) {
        stream.skipToEnd();
        return "comment";
    }
    if (stream.match(STRING)) {
        return stream.match(COLON, false) ? "propertyName" : "string";
    }
    if (stream.match(NUMBER)) {
        return "number";
    }
    if (stream.match(WORD)) {
        return findWordTag(stream.current());
    }
    stream.next();
    return null;
}

// false when the line ends before the text is found
function skipPast(stream: StringStream, text: string): boolean {
    if (stream.skipTo(text)) {
        stream.match(text);
        return true;
    }
    stream.skipToEnd();
    return false;
}

function findWordTag(word: string): string | null {
    switch (word) {
        case "true":
        case "false":
            return "bool";
        case "null":
            return "null";
        default:
            return null;
    }
}
