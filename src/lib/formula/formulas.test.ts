import { expect, test } from "vitest";
import type { FormulaResult, ResultKind } from "./calculation";
import type { FieldValue } from "./field-value";
import { calculateFormula, findDependentKeys, isForBoolean, readFormulas } from "./formulas";
import { readTokens } from "./tokens";

const VALUES: ReadonlyMap<string, FieldValue> = new Map<string, FieldValue>([
    ["price", { kind: "number", number: 12.5 }],
    ["quantity", { kind: "number", number: 3 }],
    ["unit-price", { kind: "number", number: 2 }],
    ["zero", { kind: "number", number: 0 }],
    ["debt", { kind: "number", number: -5 }],
    ["discount", { kind: "blank" }],
    ["name", { kind: "text", text: "Tea" }],
    ["status", { kind: "text", text: "paid" }],
    ["isMember", { kind: "boolean", isTrue: true }],
    ["isClosed", { kind: "boolean", isTrue: false }],
    ["lines", buildList(buildLine(4, 2, "open"), buildLine(10, 1, "paid"), buildLine(0.5, 6, "paid"))],
    ["scores", buildList(buildNumber(3), { kind: "blank" }, buildNumber(-1), buildNumber(7))],
    ["nothing", buildList()],
    ["gaps", buildList({ kind: "blank" }, { kind: "blank" })],
    [
        "stock", // one item without a count, one that is blank there, and a count that is a text
        buildList(
            buildObject({ name: { kind: "text", text: "Tea" }, price: buildNumber(2) }),
            buildObject({ count: { kind: "blank" }, price: buildNumber(3) }),
            buildObject({ count: buildNumber(5), price: buildNumber(4), isSold: { kind: "boolean", isTrue: false } }),
        ),
    ],
    ["mixed", buildList(buildNumber(1), { kind: "text", text: "two" }, buildNumber(3))],
    ["orders", buildList(buildObject({ lines: buildList(buildLine(1, 1, "open")) }))],
    ["bill", buildObject({ lines: buildList(buildLine(8, 2, "open")) })],
    ["parcel", buildObject({ width: { kind: "number", number: 4 }, "net-weight": { kind: "number", number: 0.5 } })],
    ["a.b", { kind: "number", number: 7 }],
    [
        "order",
        buildObject({
            note: { kind: "blank" },
            status: { kind: "text", text: "paid" },
            size: buildObject({ depth: { kind: "number", number: 6 } }),
        }),
    ],
]);

function buildNumber(number: number): FieldValue {
    return { kind: "number", number };
}

function buildList(...items: readonly FieldValue[]): FieldValue {
    return { kind: "list", findItems: () => items };
}

function buildLine(price: number, quantity: number, status: string): FieldValue {
    return buildObject({
        price: buildNumber(price),
        "unit-count": buildNumber(quantity),
        status: { kind: "text", text: status },
        isPaid: { kind: "boolean", isTrue: status === "paid" },
        size: buildObject({ width: buildNumber(price * 2) }),
    });
}

function buildObject(values: Readonly<Record<string, FieldValue>>): FieldValue {
    const fields = new Map(Object.entries(values));
    return { kind: "object", findValue: (key) => fields.get(key) };
}

// result, or the messages of the mistakes
function calculate(text: string, resultKind?: ResultKind): number | boolean | string {
    const [formula] = readFormulas(new Map([["total", text]]));
    return summarize(calculateFormula(formula, (key) => VALUES.get(key), resultKind));
}

function summarize(result: FormulaResult): number | boolean | string {
    switch (result.kind) {
        case "number":
            return result.number;
        case "boolean":
            return result.isTrue;
        case "blank":
            return "blank";
        case "mistakes":
            return result.mistakes.map(({ message }) => message).join(" ");
        default:
            return result satisfies never;
    }
}

// parts of the formula that the mistakes are at. Undefined for the whole formula
function findMistakeParts(text: string): readonly (string | undefined)[] {
    const [formula] = readFormulas(new Map([["total", text]]));
    const result = calculateFormula(formula, (key) => VALUES.get(key));
    if (result.kind !== "mistakes") {
        return [];
    }
    const tokens = readTokens(text);
    return result.mistakes.map(({ span }) => span && text.slice(tokens[span.first].start, tokens[span.last].end));
}

function readChain(length: number, buildFormula: (previousKey: string) => string): ReadonlyMap<string, string> {
    const texts = new Map<string, string>();
    for (let i = length; i > 0; i--) {
        texts.set(`f${i}`, buildFormula(`f${i - 1}`)); // the last one first, so the order has to change
    }
    return texts;
}

test.each([
    ["price * quantity", 37.5],
    ["{unit-price} * quantity", 6],
    ["2 + 3 * 4", 14],
    ["(2 + 3) * 4", 20],
    ["10 - 4 - 3", 3],
    ["12 / 3 / 2", 2],
    ["-2 ^ 2", -4],
    ["2 ^ 3 ^ 2", 512],
    ["2 ^ -1", 0.5],
    ["2 - -3", 5],
    ["sqrt(quantity ^ 2 + 4 ^ 2)", 5],
    ["Sqrt (16)", 4],
])("calculates %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["parcel.width * 2", 8],
    ["parcel . width", 4],
    ["parcel.{net-weight} * 2", 1],
    ["order.size.depth - parcel.width", 2],
    ["{a.b} + 1", 8],
    ["order.status == 'paid'", true],
    ["round(parcel.width, 2)", 4],
])("uses a field inside an object in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["parcel.widht", "'widht' must be a field of 'parcel'."],
    ["order.size.width", "'width' must be a field of 'order.size'."],
    ["price.width", "'price' must be an object to have the field 'width'."],
    ["discount.width", "'discount' must be filled in."],
    ["order.note * 2", "'order.note' must be filled in."],
    ["box.width", "'box' must be a field of this object."],
    ["parcel * 2", "'parcel' must be a number."],
    ["order.status * 2", "'order.status' must be a number."],
    ["parcel.constructor", "'constructor' must be a field of 'parcel'."],
    ["parcel.", "Formula must have a field after '.'."],
    ["parcel.2", "Formula must have a field after '.'."],
    ["parcel..width", "Formula must have a field after '.'."],
    [".width", "'.' must be between an object and its field, such as size.width."],
    ["self.width", "'.' must be between an object and its field, such as size.width."],
    ["parcel.root", "'root' must be written as {root} to name a field."],
])("lists the mistake in the path of %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("places the mistake at the whole path", () => {
    expect(findMistakeParts("2 * parcel.widht + price")).toEqual(["parcel.widht"]);
});

test("follows a path of 900 objects", () => {
    let value: FieldValue = { kind: "number", number: 5 };
    for (let i = 0; i < 900; i++) {
        value = buildObject({ a: value });
    }
    const [formula] = readFormulas(new Map([["total", `a${".a".repeat(900)}`]]));
    expect(calculateFormula(formula, (key) => (key === "a" ? value : undefined))).toEqual({
        kind: "number",
        number: 5,
    });
});

test("orders formulas by the first key of their paths", () => {
    const formulas = readFormulas(
        new Map([
            ["total", "size.total + width"],
            ["width", "size.width"],
        ]),
    ); // no circle
    expect(formulas.map(({ key }) => key)).toEqual(["width", "total"]);
    expect(formulas.map(({ usedPaths }) => usedPaths)).toEqual([[["size", "width"]], [["size", "total"], ["width"]]]);
});

test.each([
    ["sum(scores)", 9],
    ["count(scores)", 3],
    ["min(scores)", -1],
    ["max(scores)", 7],
    ["average(scores)", 3],
    ["sum(lines.price)", 14.5],
    ["sum(lines.price * lines.{unit-count})", 21],
    ["sum(lines.price * quantity) + 1", 44.5],
    ["max(lines.size.width)", 20],
    ["sum(bill.lines.price)", 8],
    ["round(average(lines.price), 1)", 4.8],
    ["count(lines)", 3],
    ["count(lines.status)", 3],
    ["count(lines.size)", 3],
    ["SUM(scores) > 5", true],
    ["sum(if(lines.status == 'paid', lines.price))", 10.5],
    ["sum(if(lines.isPaid, lines.price, 1))", 11.5],
    ["count(if(lines.isPaid, lines))", 2],
    ["count(if(lines.price >= 4 and not lines.isPaid, 1))", 1],
    ["max(if(lines.price < price, lines.price))", 10],
    ["sum(if(lines.price > 100, lines.price))", 0],
    ["sum(nothing.price)", 0],
    ["count(nothing)", 0],
    ["sum(gaps.price) + count(gaps)", 0],
    ["if(count(nothing) == 0, 0, average(nothing))", 0],
])("goes through a list in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["sum(stock.count)", 5],
    ["count(stock.count)", 1],
    ["sum(stock.price * stock.count)", 20],
    ["sum(if(stock.count > 1, stock.price, 100))", 4],
    ["count(stock.name)", 1],
])("leaves out the items where a value is blank or not there in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["lines.price * 2", "'lines.price' must be in a function for lists, such as sum(lines.price)."],
    ["lines.{unit-count}", "'lines.unit-count' must be in a function for lists, such as sum(lines.{unit-count})."],
    ["price * scores", "'scores' must be in a function for lists, such as sum(scores)."],
    ["sum(price)", "'price' must use a list for sum, such as sum(lines.price)."],
    ["max(price * 2)", "'price * 2' must use a list for max, such as max(lines.price)."],
    ["sum(discount)", "'discount' must be filled in."],
    ["sum(boxes.price)", "'boxes' must be a field of this object."],
    ["sum(lines.prise)", "'prise' must be a field of an item of 'lines'."],
    ["sum(lines.size.height)", "'size.height' must be a field of an item of 'lines'."],
    ["sum(lines.price * prise)", "'prise' must be a field of this object."],
    ["sum(nothing.price * prise)", "'prise' must be a field of this object."],
    ["sum(lines.price * scores)", "'sum' must use only one list, and not 'lines' and 'scores'."],
    ["sum(lines)", "'lines' must be a number."],
    ["sum(lines.status)", "'lines.status' must be a number."],
    ["sum(mixed)", "In mixed[1], 'mixed' must be a number."],
    ["sum(1 / (lines.price - 4))", "In lines[0], '(lines.price - 4)' must not be 0, as nothing can be divided by it."],
    ["sum(lines.price * discount)", "'discount' must be filled in."],
    ["count(lines.isPaid)", "'lines.isPaid' must be in an if for count, such as count(if(lines.isPaid, 1))."],
    ["count(lines.price > 5)", "'lines.price > 5' must be in an if for count, such as count(if(lines.price > 5, 1))."],
    ["sum(orders.lines.price)", "'orders.lines.price' must not be a list inside a list."],
    ["count(orders.lines)", "'orders.lines' must not be a list inside a list."],
    ["average(nothing.price)", "'nothing.price' must have at least one value for average."],
    [
        "min(if(lines.price > 99, lines.price))",
        "'if(lines.price > 99, lines.price)' must have at least one value for min.",
    ],
    ["sum(lines.price / max(lines.price))", "'max' must not be inside 'sum', so move it to another field."],
    ["max(price, 0)", "'max' must have the form max(values), such as max(lines.price)."],
    ["sum()", "Formula must have a field or a value before ')'."],
    [
        "sum(2 * if(lines.isPaid, lines.price))",
        "'if' must have an else when another part uses its result, such as if(isMember, 10, 0).",
    ],
])("says what is wrong with the list in %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("lists every mistake for the items once, in the order of the formula", () => {
    expect(findMistakeParts("sum(mixed * 2) + sum(lines.a + lines.b)")).toEqual(["mixed", "lines.a", "lines.b"]);
});

test("says nothing about the values of a list that is not needed", () => {
    expect(calculate("if(true, 1, average(nothing) + sum(1 / (lines.price - 4)))")).toBe(1);
    expect(calculate("if(true, 1, sum(lines.prise))")).toBe("'prise' must be a field of an item of 'lines'.");
});

test("adds up a long list without drift, and takes the largest of 200,000 items", () => {
    const items = Array.from({ length: 200_000 }, () => buildNumber(0.1));
    const [sum, max] = readFormulas(
        new Map([
            ["sum", "sum(items)"],
            ["max", "max(items * 2)"],
        ]),
    ).map((formula) => calculateFormula(formula, () => ({ kind: "list", findItems: () => items })));
    expect(sum).toEqual({ kind: "number", number: 20_000 });
    expect(max).toEqual({ kind: "number", number: 0.2 });
    const cents = buildList(buildNumber(0.1), buildNumber(0.2), buildNumber(-0.3));
    const [total] = readFormulas(new Map([["total", "sum(cents)"]]));
    expect(calculateFormula(total, () => cents)).toEqual({ kind: "number", number: 0 });
});

test.each([
    ["round(2.5)", 3],
    ["round(-2.5)", -3],
    ["round(1.005, 2)", 1.01],
    ["round(price * 0.1, 1)", 1.3],
    ["round(2 ^ 60, 2)", 1152921504606850000],
])("rounds halves away from zero in %s", (text, result) => {
    expect(calculate(text)).toBeCloseTo(result, 10);
});

test("rounds off floating-point errors", () => {
    expect(calculate("0.1 + 0.2")).toBe(0.3);
    expect(calculate("0.1 + 0.2 - 0.3")).toBe(0);
    expect(calculate("sqrt(0.3 - 0.1 - 0.2)")).toBe(0);
    expect(calculate("1.1 * 3")).toBe(3.3);
    expect(calculate("1 - 0.000000000001")).toBe(0.999999999999);
});

test.each([
    ["", "Formula must end with a field or a value."],
    ["price *", "Formula must end with a field or a value."],
    ["* price", "Formula must have a field or a value before '*'."],
    ["price quantity", "Formula must have an operator before 'quantity'."],
    ["(price", "Formula must close its parenthesis."],
    ["price)", "Formula must open its parenthesis."],
    ["1,5 * price", "Formula must have a comma only in a function, and a point in a number."],
    ["{price", "Formula must close its brace."],
    ["price {quantity", "Formula must close its brace."],
    ["[price] * 2", "'[' must be after a list, such as lines[0]."],
    ["sum(scores)[0]", "'[' must be after a list, such as lines[0]."],
    ["price]", "Formula must open its bracket."],
    ["price : 2", "':' must be between a field and its value in brackets, such as lines[name: \"Coffee\"]."],
    ["price % 2", "Formula must not contain '%'."],
    ["total(price)", "'total' must be a function to be before '(', such as sqrt."],
    ["root * 2", "'root' must be written as {root} to name a field."],
    ["sqrt(1, 2)", "'sqrt' must have the form sqrt(x), such as sqrt(16)."],
    ["round(1, 2, 3)", "'round' must have the form round(number, decimals = 0), such as round(total, 2)."],
])("says what is wrong with %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["price * size", "'size' must be a field of this object."],
    ["price * round", "'round' must have parentheses, such as round(total, 2)."],
    ["price - discount", "'discount' must be filled in."],
    ["price * name", "'name' must be a number."],
    ["-isMember", "'isMember' must be a number."],
    ["price / zero", "'zero' must not be 0, as nothing can be divided by it."],
    ["price / (quantity - 3)", "'(quantity - 3)' must not be 0, as nothing can be divided by it."],
    ["sqrt(debt)", "'debt' must be 0 or more for sqrt."],
    ["debt ^ 0.5", "'debt' must be 0 or more for a power that is no integer."],
    ["zero ^ -1", "'zero' must not be 0 for a negative power."],
    ["round(price, 1.5)", "'1.5' must be an integer in [0, 15] for round."],
    ["10 ^ 400", "Result must be a smaller number."],
])("says which value does not fit in %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["price *", "*"],
    ["* price", "*"],
    ["price quantity", "quantity"],
    ["2 * (price", "("],
    ["price)", ")"],
    ["1,5 * price", ","],
    ["2 * total(price)", "total"],
    ["2 + sqrt(1, 2)", "sqrt(1,"],
    ["price * size", "size"],
    ["price / (quantity - 3)", "(quantity - 3)"],
    ["1 + sqrt(debt * 2)", "debt * 2"],
    ["round(price, 1.5)", "1.5"],
    ["1 + total", "total"],
    ["", undefined],
])("tells the part with the mistake in %s", (text, part) => {
    expect(findMistakeParts(text)).toEqual([part]);
});

test.each([
    ["sqrt(total) * pric", ["total", "pric"]],
    ["size + size", ["size", "size"]],
    ["round(size, 1.5) - discount", ["size", "1.5", "discount"]],
    ["sqrt(debt) + price / zero", ["debt", "zero"]],
    ["1 / (zero * size) + name", ["size", "name"]], // nothing about a division by what is unknown
    ["(1 / zero) ^ 0.5 + sqrt(1 / zero)", ["zero", "zero"]],
    ["size + price *", ["*"]], // the rest of a formula that cannot be read is a guess
])("tells every mistake in %s that does not follow from another", (text, parts) => {
    expect(findMistakeParts(text)).toEqual(parts);
});

// ============ one item of a list ============

test.each([
    ["scores[0] + scores[3]", 10],
    ["lines[1].price", 10],
    ["lines [ 2 ] . price", 0.5],
    ["lines[1].size.width", 20],
    ["orders[0].lines[0].price", 1],
    ["bill.lines[0].price", 8],
    ["lines[price: 4].{unit-count}", 2],
    ["lines[price: 0.1 + 0]", "Formula must have a comma or ']' before '+'."],
    ['lines[status: "open"].price', 4],
    ["lines[status: 'paid', {unit-count}: 1].price", 10],
    ["lines[status: status, isPaid: TRUE, price: 0.5].{unit-count}", 6],
    ["lines[isPaid: isClosed].price", 4],
    ["lines[price: scores[3]].price", "'lines[price: scores[3]]' must match an item, and none has the 'price' 7."],
    ["lines[price: lines[{unit-count}: 1].price].status == 'paid'", true],
    ["scores[1] == 2", "'scores[1]' must be filled in."],
    ["if(isClosed, scores[9] + lines[status: 'sold'].price, 5)", 5],
])("uses one item of a list in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["sum(orders[0].lines.price)", 1],
    ["sum(orders.lines[0].price)", 1],
    ["sum(orders.lines[1].price)", "'lines[1].price' must be a field of an item of 'orders'."],
    ["sum(lines.price * lines[1].price)", 145],
    ["sum(scores * bill.lines[0].price)", 72],
    ["max(lines.price * orders[0].lines[status: 'open'].price)", 10],
    ["sum(lines[0].price)", "'lines[0].price' must use a list for sum, such as sum(lines.price)."],
])("uses one item in a function for lists in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test.each([
    ["lines[3].price", "The index of 'lines[3]' must be from 0 to 2."],
    ["lines[-1].price", "The index of 'lines[-1]' must be from 0 to 2."],
    ["bill.lines[1].price", "The index of 'bill.lines[1]' must be 0."],
    ["nothing[0]", "'nothing' must have an item for 'nothing[0]'."],
    ["price[0]", "'price' must be a list to have an item."],
    ["boxes[0]", "'boxes' must be a field of this object."],
    ["lines[0] * 2", "'lines[0]' must be a number."],
    ["lines[0].prise", "'prise' must be a field of 'lines[0]'."],
    [
        "lines[status: 'sold'].price",
        "'lines[status: \"sold\"]' must match an item, and none has the 'status' \"sold\".",
    ],
    ["lines[status: name].price", "'lines[status: name]' must match an item, and none has the 'status' \"Tea\"."],
    ["lines[status: 'paid'].price", "'lines[status: \"paid\"]' must match one item, and not 2, so add another field."],
    ["lines[stat: 'paid'].price", "'stat' must be a field of an item of 'lines'."],
    ["scores[name: 'Tea']", "'name' must be a field of an item of 'scores'."],
    ["lines[price: '4'].price", "'price' must be compared with a number in 'lines[price: \"4\"]'."],
    ["lines[status: paid].price", 'Text must be in quotes, such as "paid", as there is no field of that name.'],
    ["lines[status: discount].price", "'discount' must be filled in."],
    ["lines[status: lines.status].price", "'lines.status' must be one value to find an item by."],
    ["lines[status: parcel].price", "'parcel' must be a text, a number, or a boolean to find an item by."],
    ["lines[status: parcel.depth].price", "'depth' must be a field of 'parcel'."],
    ["if(isClosed, lines[stat: 'x'].price, 5)", "'stat' must be a field of an item of 'lines'."],
])("says why %s names no single item", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["lines[]", "'lines[]' must name an item, such as 0 for the first one."],
    ["lines[1.5]", "The index of 'lines[1.5]' must be an integer."],
    ["lines[price]", "'lines[price]' must have an index, or a field and its value, such as name: \"Coffee\"."],
    ['lines["Tea"]', '\'lines["Tea"]\' must have an index, or a field and its value, such as name: "Coffee".'],
    ["lines[1 + 1]", "'lines[1 + 1]' must have an index, or a field and its value, such as name: \"Coffee\"."],
    ["lines[status == 'paid']", "'==' must be ':' in brackets."],
    ["lines[status: ]", "Formula must have a field or a value after ':'."],
    ["lines[status: self]", "'self' must be written as {self} to name a field."],
    ["lines[status: 'paid' price: 4]", "Formula must have a comma or ']' before 'price'."],
    [
        "lines[price: 4, ]",
        "'lines[price: 4, ]' must have an index, or a field and its value, such as name: \"Coffee\".",
    ],
    ["lines[0", "Formula must close its bracket."],
    ["lines[status: 'paid'", "Formula must close its bracket."],
    ["lines[status: 'paid", "Formula must close its quote."],
    ["self[0]", "'[' must be after a list, such as lines[0]."],
])("says what is wrong with the brackets of %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("places a mistake at the item, or at the brackets", () => {
    expect(findMistakeParts("2 * lines[9].price")).toEqual(["lines[9].price"]);
    expect(findMistakeParts("2 * lines[1.5].price")).toEqual(["[1.5]"]);
    expect(findMistakeParts("2 * lines[status == 'paid']")).toEqual(["=="]);
});

test("knows the fields in a lookup as used", () => {
    const formulas = readFormulas(
        new Map([
            ["total", "lines[name: drink].price"],
            ["drink", "total"],
        ]),
    );
    expect(formulas.map(({ circularKeys }) => circularKeys.size)).toEqual([1, 1]);
});

test("looks through a list once for a lookup inside a function for lists", () => {
    let readCount = 0;
    const products = Array.from({ length: 1000 }, (_, index): FieldValue => {
        const findValue = (key: string): FieldValue => {
            readCount += 1;
            return key === "name" ? { kind: "text", text: `p${index}` } : buildNumber(2);
        };
        return { kind: "object", findValue };
    });
    const values = new Map<string, FieldValue>([
        ["products", buildList(...products)],
        ["items", buildList(...products.map(() => buildNumber(1)))],
    ]);
    const [formula] = readFormulas(new Map([["total", 'sum(items * products[name: "p7"].price)']]));
    expect(calculateFormula(formula, (key) => values.get(key))).toEqual({ kind: "number", number: 2000 });
    expect(readCount).toBeLessThan(5000);
});

// ============ conditions ============

test.each([
    ["price > 12", true],
    ["price < 12.5", false],
    ["price <= 12.5", true],
    ["quantity >= 4", false],
    ["quantity == 3", true],
    ["quantity != 3", false],
    ["status == 'paid'", true],
    ['status == "paid"', true],
    ['status == "price"', false],
    ["status == 'Paid'", false],
    ["'paid' != status", false],
    ["isMember == true", true],
    ["isMember", true],
    ["not isMember", false],
    ["NOT isMember OR True", true],
    ["price + 1 > quantity * 4", true],
    ["(price > 1) == (quantity > 1)", true],
])("decides %s", (text, isTrue) => {
    expect(calculate(text)).toBe(isTrue);
    expect(calculate(text, "boolean")).toBe(isTrue);
});

test("joins with not first, then and, then or", () => {
    expect(calculate("true or false and false")).toBe(true);
    expect(calculate("(true or false) and false")).toBe(false);
    expect(calculate("not false and false")).toBe(false);
    expect(calculate("not (false and false)")).toBe(true);
    expect(calculate("not quantity == 3")).toBe(false);
    expect(calculate("not not isMember")).toBe(true);
});

test("compares numbers without their floating-point errors", () => {
    expect(calculate("0.1 + 0.2 == 0.3")).toBe(true);
    expect(calculate("0.1 + 0.2 > 0.3")).toBe(false);
    expect(calculate("1.1 * 3 <= 3.3")).toBe(true);
    expect(calculate("0.1 == 0.100000000001")).toBe(false);
});

test("stops at the first part that decides", () => {
    expect(calculate("zero != 0 and price / zero > 3")).toBe(false);
    expect(calculate("zero == 0 or price / zero > 3")).toBe(true);
    expect(calculate("isClosed and discount > 3")).toBe(false);
    expect(calculate("isMember and price / zero > 3")).toBe("'zero' must not be 0, as nothing can be divided by it.");
    expect(calculate("isClosed and (isMember and discount > 3)")).toBe(false);
    expect(calculate("(isClosed and isMember) or discount > 3")).toBe("'discount' must be filled in.");
});

test.each([
    ["isClosed and size > 3", "'size' must be a field of this object."],
    ["isMember or price", "'price' must be true or false."],
    ["isMember or name > 3", "'name' must be a number."],
    ["isMember or total > 3", "'total' must not be used in its own formula."],
    ["isClosed and name == 3", "'name == 3' must compare values of the same type, and not a text and a number."],
])("tells what is wrong with any values in %s, also where it is not needed", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    ["name > 3", "'name' must be a number."],
    ["price and isMember", "'price' must be true or false."],
    ["not 'paid'", "'paid' must be true or false."],
    ['"unit-price" * 2', '"unit-price" must be written as {unit-price} to name a field.'],
    ['"isMember" and price > 2', '"isMember" must be written as isMember to name a field.'],
    ['price == "paid"', "'price == \"paid\"' must compare values of the same type, and not a number and a text."],
    ["price * (status == 'paid')", `"(status == 'paid')" must be a number.`],
    ["price == status", "'price == status' must compare values of the same type, and not a number and a text."],
    ["isMember != 'yes'", `"isMember != 'yes'" must compare values of the same type, and not a boolean and a text.`],
    ["lines == lines", "'lines == lines' must not compare objects or lists."],
    ["discount == 3", "'discount' must be filled in."],
    ["10 ^ 400 > 3", "'10 ^ 400' must be a smaller number."],
    ["10 ^ 400 == 3", "'10 ^ 400' must be a smaller number."],
    ["'paid'", "Formula must give a number, true, or false."],
    ["lines", "Formula must give a number, true, or false."],
])("says which value does not fit in the condition %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("says that a text is in quotes, where the other side can be one", () => {
    const message = 'Text must be in quotes, such as "open", as there is no field of that name.';
    expect(calculate("status == open")).toBe(message);
    expect(calculate("open != status")).toBe(message);
    expect(calculate("discount == open")).toBe(`'discount' must be filled in. ${message}`);
    expect(calculate("price == open")).toBe("'open' must be a field of this object.");
    expect(calculate("statu == 'open'")).toBe("'statu' must be a field of this object.");
});

test.each([
    ["1 < price < 5", "'1 < price < 5' must be two comparisons, such as 1 < price and price < 5."],
    ["price = 2", "'=' must be '=='."],
    ["=price * 2", "Formula must not start with '='."],
    ["price <> 2", "'<>' must be '!='."],
    ["isMember && isClosed", "'&&' must be 'and'."],
    ["isMember & isClosed", "'&' must be 'and'."],
    ["isMember || isClosed", "'||' must be 'or'."],
    ["isMember | isClosed", "'|' must be 'or'."],
    ["!isMember", "'!' must be 'not'."],
    ["isMember == not isClosed", "'not' must be in parentheses after an operator, such as (not isMember)."],
    ["isMember and", "Formula must end with a field or a value."],
    ["isMember and or isClosed", "Formula must have a field or a value before 'or'."],
    ["isMember not isClosed", "Formula must have an operator before 'not'."],
    ["status 'paid'", "Formula must have an operator before 'paid'."],
    ["status == 'paid", "Formula must close its quote."],
    ['status == "paid', "Formula must close its quote."],
])("says what is wrong with the condition %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("gives only what the field takes", () => {
    expect(calculate("price > 2", "number")).toBe("Formula must give a number.");
    expect(calculate("price * 2", "boolean")).toBe("Formula must give true or false.");
    expect(calculate("'paid'", "boolean")).toBe("Formula must give true or false.");
    expect(calculate("size", "boolean")).toBe("'size' must be a field of this object.");
});

test("reads long conditions within the limits", () => {
    expect(calculate(`${"not ".repeat(498)}true`)).toBe(true);
    expect(calculate(`true${" and true".repeat(220)}`)).toBe(true);
    expect(calculate(`${"(".repeat(10)}1 < 2${")".repeat(10)}`)).toBe(true);
});

// ============ if ============

test.each([
    ["if(isMember, 10, 0)", 10],
    ["if(isClosed, 10, 0)", 0],
    ["IF (price > 100, 25, price > 10, 10, 0)", 10],
    ["if(isMember, 1, isMember, 2, 3)", 1],
    ["if(isClosed, 1, isClosed, 2, 3)", 3],
    ["if(isMember, 20)", 20],
    ["if(isClosed, 20)", "blank"],
    ["if(isClosed, 20, price > 100, 30)", "blank"],
    ["price * if(isMember, 2, 1)", 25],
    ["if(isMember, if(isClosed, 1, 2), 3)", 2],
    ["if(isMember, if(isClosed, 1), 3)", "blank"],
    ["if(if(isMember, isClosed, true), 1, 2)", 2],
    ["if(isMember, price > 100, true)", false],
    ["if(isMember, 'a', 'b') == 'a'", true],
])("takes the first result with a true condition in %s", (text, result) => {
    expect(calculate(text)).toBe(result);
});

test("calculates only the result that it takes", () => {
    expect(calculate("if(zero == 0, 0, price / zero)")).toBe(0);
    expect(calculate("if(isMember, 1, price / zero > 3, 2, discount)")).toBe(1);
    expect(calculate("if(isClosed, discount, 5)")).toBe(5);
    expect(calculate("if(isMember, discount, 5)")).toBe("'discount' must be filled in.");
    expect(calculate("if(discount > 3, price / zero, 5)")).toBe("'discount' must be filled in.");
    expect(calculate("isClosed and if(isMember, price / zero, 1) > 0")).toBe(false);
});

test.each([
    ["if(isMember, 1, size)", "'size' must be a field of this object."],
    ["if(isMember, 1, total)", "'total' must not be used in its own formula."],
    ["if(isMember, 1, name * 2)", "'name' must be a number."],
    ["if(isMember, 1, price, 2, 3)", "'price' must be true or false."],
    ["if(isMember, 1, 'none')", "'if' must give results of the same type, and not a number and a text."],
    ["if(isMember, 1, isClosed)", "'if' must give results of the same type, and not a number and a boolean."],
    ["if(isMember, lines)", "Formula must give a number, true, or false."],
    ["if(price, 1, 2)", "'price' must be true or false."],
])("tells what is wrong with any values in %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test.each([
    "2 * if(isMember, 1)",
    "if(isMember, 1) > 0",
    "not if(isMember, true)",
    "if(if(isMember, true), 1, 2)",
    "sqrt(if(isMember, 1))",
    "2 * if(isMember, 1, if(isMember, 2))",
])("needs an else in %s, also while the condition is true", (text) => {
    expect(calculate(text)).toBe(
        "'if' must have an else when another part uses its result, such as if(isMember, 10, 0).",
    );
});

test.each([
    ["if(isMember)", "'if' must have the form if(condition, result, else = blank), such as if(isMember, 10, 0)."],
    ["if()", "Formula must have a field or a value before ')'."],
    ["if(isMember, 1", "Formula must close its parenthesis."],
    ["if", "'if' must have parentheses, such as if(isMember, 10, 0)."],
])("says what is wrong with %s", (text, message) => {
    expect(calculate(text)).toBe(message);
});

test("takes many conditions, and 10 of them inside each other", () => {
    expect(calculate(`if(${"isClosed, 1, ".repeat(150)}2)`)).toBe(2);
    expect(calculate(`${"if(isMember, ".repeat(10)}1${", 2)".repeat(10)}`)).toBe(1);
    expect(calculate(`${"if(isMember, ".repeat(11)}1${", 2)".repeat(11)}`)).toBe(
        "Formula must have at most 10 levels of parentheses, so move a part to another field.",
    );
});

test("knows a formula for a boolean without the values", () => {
    expect(["price > 2", "not isOpen", "true", "if(isOpen, price > 2)", "if(a, b, false)"].map(isForBoolean)).toEqual(
        Array(5).fill(true),
    );
    expect(["price", "price * 2", "if(isOpen, 2)", "price >"].map(isForBoolean)).toEqual(Array(4).fill(false));
});

test("finds the fields in every part of an if", () => {
    const [formula] = readFormulas(new Map([["total", "if(a, b, c > 1, d, e)"]]));
    expect([...formula.usedKeys]).toEqual(["a", "b", "c", "d", "e"]);
});

// ============ limits and order ============

test("takes at most 10 levels of parentheses and 2000 characters", () => {
    expect(calculate(`${"(".repeat(10)}1${")".repeat(10)}`)).toBe(1);
    expect(calculate(`${"sqrt(".repeat(11)}1${")".repeat(11)}`)).toBe(
        "Formula must have at most 10 levels of parentheses, so move a part to another field.",
    );
    expect(calculate(`1${"+1".repeat(999)}`)).toBe(1000);
    expect(calculate(`1${"+1".repeat(1000)}`)).toBe("Formula must have at most 2000 characters.");
    expect(calculate(`${"-".repeat(1998)}1`)).toBe(1);
});

test("never finds a field that is not in the object", () => {
    for (const key of ["__proto__", "constructor", "toString"]) {
        expect(calculate(key)).toBe(`'${key}' must be a field of this object.`);
    }
});

test("puts each formula after the ones that it uses", () => {
    const texts = new Map([
        ["total", "net + tax"],
        ["tax", "net * 0.1"],
        ["net", "price * quantity"],
    ]);
    expect(readFormulas(texts).map(({ key }) => key)).toEqual(["net", "tax", "total"]);
});

test("finds formulas that use each other, and not the ones that use those", () => {
    const texts = new Map([
        ["a", "b"],
        ["b", "a + 1"],
        ["c", "a"],
        ["d", "d"],
        ["e", "self + a"],
    ]);
    const messages = readFormulas(texts).map((formula) => {
        const result = calculateFormula(formula, () => ({ kind: "number", number: 1 }));
        return [formula.key, summarize(result)];
    });
    expect(Object.fromEntries(messages)).toEqual({
        a: "'b' must not be used, as it depends on 'a'.",
        b: "'a' must not be used, as it depends on 'b'.",
        c: 1,
        d: "'d' must not be used in its own formula.",
        e: "'self' must not be used in a saved formula.",
    });
});

test("finds every formula that leads back to a field", () => {
    const texts = new Map([
        ["net", "price * quantity"],
        ["tax", "net * 0.1"],
        ["total", "net + tax"],
        ["share", "price / 2"],
        ["a", "b + price"],
        ["b", "a"],
    ]);
    const formulas = readFormulas(texts);
    expect([...findDependentKeys(formulas, "net")].sort()).toEqual(["net", "tax", "total"]);
    expect([...findDependentKeys(formulas, "total")]).toEqual(["total"]);
    expect([...findDependentKeys(formulas, "price")].sort()).toEqual([
        "a",
        "b",
        "net",
        "price",
        "share",
        "tax",
        "total",
    ]);
    expect(findDependentKeys(readFormulas(readChain(10_000, (previousKey) => previousKey)), "f1").size).toBe(10_000);
});

test("orders 1000 formulas that each use the one before twice, and a chain of 10000", () => {
    const twice = readFormulas(readChain(1000, (previousKey) => `${previousKey} + ${previousKey}`));
    expect(twice.map(({ key }) => key).slice(0, 2)).toEqual(["f1", "f2"]);
    const chain = readFormulas(readChain(10_000, (previousKey) => `${previousKey} + 1`));
    expect(chain.at(-1)?.key).toBe("f10000");
});

test("finds a circle of 5000 formulas", () => {
    const texts = new Map(readChain(5000, (previousKey) => previousKey)).set("f0", "f5000");
    expect(readFormulas(texts).every(({ circularKeys }) => circularKeys.size === 1)).toBe(true);
});
