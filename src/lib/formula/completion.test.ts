import { expect, test } from "vitest";
import {
    findCallAt,
    findComparedPath,
    findCompletion,
    findFieldAt,
    findMatches,
    findOpenText,
    isInAggregate,
    isValueMissing,
} from "./completion";
import type { ObjectPath } from "./completion";

const NAMES = ["price", "quantity", "unit-price", "shipping cost", "parcel"];
const INNER_NAMES = new Map([
    ["parcel", ["width", "net-weight", "lid"]],
    ["parcel.lid", ["height"]],
]);

function findNames(objectPath: ObjectPath): readonly string[] {
    return objectPath.length === 0 ? NAMES : (INNER_NAMES.get(objectPath.join(".")) ?? []);
}

// `|` is the caret. Gives the part to replace and the typed name
function complete(marked: string): readonly [string, string] | null {
    const caret = marked.indexOf("|");
    const text = marked.replace("|", "");
    const completion = findCompletion(text, caret, findNames);
    return completion && [text.slice(completion.start, completion.end), completion.query];
}

test.each([
    ["|", "", ""],
    ["price * |", "", ""],
    ["sqrt(|)", "", ""],
    ["pri|", "pri", "pri"],
    ["price * qu|", "qu", "qu"],
    ["pr|ice * 2", "price", "pr"],
    ["price - x|", "x", "x"],
    ["price > qu|", "qu", "qu"],
    ["price > 2 and not qu|", "qu", "qu"],
    ["price == 'qu' or |", "", ""],
])("completes %s", (marked, replaced, query) => {
    expect(complete(marked)).toEqual([replaced, query]);
});

test.each([
    ["2 * unit-pr|", "unit-pr", "unit-pr"],
    ["shipping c|", "shipping c", "shipping c"],
    ["{|}", "{}", ""],
    ["{unit-|} * 2", "{unit-}", "unit-"],
    ["{unit-pr|", "{unit-pr", "unit-pr"],
    ["{unit-pr| * {shipping cost}", "{unit-pr", "unit-pr"],
    ["price * {ship|ping cost}", "{shipping cost}", "ship"],
])("completes a key that needs braces in %s", (marked, replaced, query) => {
    expect(complete(marked)).toEqual([replaced, query]);
});

test.each([
    ["parcel.|", "", "", ["parcel"]],
    ["2 * parcel . |", "", "", ["parcel"]],
    ["parcel.wi|", "wi", "wi", ["parcel"]],
    ["parcel.wi|dth * 2", "width", "wi", ["parcel"]],
    ["parcel.net-w|", "net-w", "net-w", ["parcel"]],
    ["parcel.{net-|}", "{net-}", "net-", ["parcel"]],
    ["parcel.x|", "x", "x", ["parcel"]],
    ["sqrt(parcel.lid.he|)", "he", "he", ["parcel", "lid"]],
    ["{shipping cost}.|", "", "", ["shipping cost"]],
    ["parcel.width * pri|", "pri", "pri", []],
])("completes a field inside an object in %s", (marked, replaced, query, objectPath) => {
    const text = marked.replace("|", "");
    const completion = findCompletion(text, marked.indexOf("|"), findNames);
    expect(completion && text.slice(completion.start, completion.end)).toBe(replaced);
    expect(completion).toMatchObject({ query, objectPath });
});

test.each([
    "price |",
    "2 * 3 .|",
    "self.|",
    "sqrt(price).|",
    "parcel..|",
    ".|",
    "parcel.width |",
    "price qu|",
    "2|",
    "(price)|",
    "round(price, 2) |",
    "price == 'qu|'",
    "price == 'qu|",
    "price == 'paid'|",
    'price == "qu|"',
    'price == "qu|',
    "{unit-price}|",
    "true|",
    "price > 2 and not|",
])("offers nothing for %s", (marked) => {
    expect(complete(marked)).toBeNull();
});

test.each([
    ["|", true],
    ["price * |", true],
    ["price * | + 2", true],
    ["sqrt(|)", true],
    ["round(price, |)", true],
    ["parcel.|", true],
    ["parcel.| * 2", true],
    ["price |* 2", false],
    ["price *| 2", false],
    ["price + |-2", false],
    ["price > 2 and | or price", true],
    ["price > 2 and |not price", false],
    ["price + |(2)", false],
    ["price * 2|", false],
])("tells whether a value is missing in %s", (marked, isMissing) => {
    expect(isValueMissing(marked.replace("|", ""), marked.indexOf("|"))).toBe(isMissing);
});

test.each([
    ["status == '|'", "''", ""],
    ["status == 'pa|'", "'pa'", "pa"],
    ["status == 'pa|id' and price", "'paid'", "pa"],
    ["status == 'pa|", "'pa", "pa"],
    ['status == "|"', '""', ""],
    ['status == "pa|id" and price', '"paid"', "pa"],
    ["status == \"it's|", "\"it's", "it's"],
])("completes the text in %s", (marked, replaced, query) => {
    const text = marked.replace("|", "");
    const openText = findOpenText(text, marked.indexOf("|"));
    expect(openText && [text.slice(openText.start, openText.end), openText.query]).toEqual([replaced, query]);
});

test.each(["status == |", "status == 'paid'|", "status == |'paid'", "{unit-|price}", "{unit-|"])(
    "finds no text at %s",
    (marked) => {
        expect(findOpenText(marked.replace("|", ""), marked.indexOf("|"))).toBeNull();
    },
);

test.each([
    ["status == |", "status"],
    ["price > 2 and {order status} != |'paid'", "order status"],
    ["self == |", "total"],
    ["parcel.lid == |", "parcel.lid"],
    ["status < |", undefined],
    ["'paid' == |", undefined],
    ["status == 'paid' and |", undefined],
    ["|", undefined],
])("finds the field that is compared in %s", (marked, key) => {
    expect(findComparedPath(marked.replace("|", ""), marked.indexOf("|"), "total")?.join(".")).toBe(key);
});

test("puts names that start with the typed text first", () => {
    const choices = NAMES.map((name) => ({ name }));
    expect(findMatches(choices, "PRI").map(({ name }) => name)).toEqual(["price", "unit-price"]);
    expect(findMatches(choices, "")).toEqual(choices);
});

test("finds the field at the caret", () => {
    const text = "sqrt(price) * {unit-price}";
    expect(findFieldAt(text, 7, "total")).toMatchObject({ start: 5, end: 10, path: ["price"] });
    expect(findFieldAt(text, text.length, "total")).toMatchObject({ path: ["unit-price"], start: 14 });
    expect(findFieldAt(text, 2, "total")).toBeUndefined();
    expect(findFieldAt("2 * self", 5, "total")).toMatchObject({ path: ["total"], start: 4 });
});

test("finds the object and the field at the caret in a path", () => {
    const text = "2 * parcel.lid.height";
    expect(findFieldAt(text, 6, "total")).toMatchObject({ start: 4, end: 10, path: ["parcel"] });
    expect(findFieldAt(text, 12, "total")).toMatchObject({ start: 11, end: 14, path: ["parcel", "lid"] });
    expect(findFieldAt(text, text.length, "total")).toMatchObject({ path: ["parcel", "lid", "height"] });
});

test.each([
    ["2 * round(|", "round", 0],
    ["round(price|, 2)", "round", 0],
    ["round(price,| 2)", "round", 1],
    ["round(price, 2, |)", "round", 2],
    ["round(sqrt(|), 2)", "sqrt", 0],
    ["round(sqrt(4), |2)", "round", 1],
    ["round((price + |1), 2)", "round", 0],
])("finds the argument at the caret in %s", (marked, name, argumentIndex) => {
    const caret = marked.indexOf("|");
    expect(findCallAt(marked.replace("|", ""), caret)).toMatchObject({ definition: { name }, argumentIndex });
});

test.each([
    ["sum(|", true],
    ["sum(lines.price * |)", true],
    ["sum(if(lines.isPaid, (|)))", true],
    ["sum(lines.price)|", false],
    ["sum|(lines)", false],
    ["sum(lines.price) + sqrt(|", false],
    ["(|", false],
])("tells whether the caret is inside a function for lists in %s", (marked, isInside) => {
    expect(isInAggregate(marked.replace("|", ""), marked.indexOf("|"))).toBe(isInside);
});

test("counts the arguments up to the end of the function", () => {
    const text = "2 + if(a, round(b, 2), c, d, e) + f";
    expect(findCallAt(text, text.indexOf("c,"))).toMatchObject({ argumentIndex: 2, argumentCount: 5 });
    expect(findCallAt(text, text.indexOf("2)"))).toMatchObject({ argumentIndex: 1, argumentCount: 2 });
    expect(findCallAt("if(a, ", 6)).toMatchObject({ argumentIndex: 1, argumentCount: 2 });
});

test.each(["|round(1)", "round|(1)", "round(1)|", "(price |)", "round |"])("finds no function around %s", (marked) => {
    expect(findCallAt(marked.replace("|", ""), marked.indexOf("|"))).toBeNull();
});
