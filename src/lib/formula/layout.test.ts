import { expect, test } from "vitest";
import { layOutFormula, writeOnOneLine } from "./layout";

const LINE_LENGTH = 20;

test.each([
    ["price*quantity", "price * quantity"],
    ["  price\n  * quantity\r\n- 2 ", "price * quantity - 2"],
    ["sqrt (\n  width ^ 2+height^2\n)", "sqrt(width ^ 2 + height ^ 2)"],
    ["round( total*0.1 ,2 )", "round(total * 0.1, 2)"],
    ["2 - - 3 * ( - x )", "2 - -3 * (-x)"],
    ["{unit-price}*{a  b}", "{unit-price} * {a  b}"],
    ["a>=2 and  not(b!='x  y')", "a >= 2 and not (b != 'x  y')"],
    ['a=="x  y"', 'a == "x  y"'],
    ["a == -1 or - b<2", "a == -1 or -b < 2"],
    ["size . width*size.{unit-price}", "size.width * size.{unit-price}"],
    ["lines [ 0 ] .price-scores[1]", "lines[0].price - scores[1]"],
    ['lines[name:"Tea",cost :- 2].price', 'lines[name: "Tea", cost: -2].price'],
    [" \n ", ""],
])("writes %j on one line", (text, line) => {
    expect(writeOnOneLine(text)).toBe(line);
    expect(writeOnOneLine(line)).toBe(line);
});

test("keeps the spaces of a formula that it cannot read", () => {
    expect(writeOnOneLine("max(status == 'not  paid',\n  0,  total)")).toBe("max(status == 'not  paid', 0,  total)");
    expect(writeOnOneLine("price  *")).toBe("price  *");
});

test("does not make a formula too long with spaces", () => {
    const formula = `1${"+1".repeat(999)}`;
    expect(writeOnOneLine(formula)).toBe(formula);
});

test.each([
    ["price * quantity", "price * quantity"],
    ["price * quantity - discount + 1", "price * quantity\n- discount\n+ 1"],
    ["unit_price * quantity * share - discount", "unit_price\n  * quantity\n  * share\n- discount"],
    ["discount - unit_price * quantity", "discount\n- unit_price\n  * quantity"],
    ["(unit_price + discount) * 2", "(\n  unit_price\n  + discount\n)\n* 2"],
    ["round(unit_price * quantity, 2)", "round(\n  unit_price\n  * quantity,\n  2\n)"],
    ['lines[name: "Oat latte", size: "L"].price * 2', 'lines[name: "Oat latte", size: "L"].price\n* 2'],
    ["-(unit_price + discount)", "-(\n  unit_price\n  + discount\n)"],
    ["price >= 100 and isMember or isStaff", "price >= 100\n  and isMember\nor isStaff"],
    ["not unit_price >= quantity and isMember", "not unit_price\n  >= quantity\nand isMember"],
    ["status_of_order == 'paid  twice'", "status_of_order\n== 'paid  twice'"],
    ["if(total > 9, 25, total > 5, 10, 0)", "if(\n  total > 9, 25,\n  total > 5, 10,\n  0\n)"],
    ["if(total_of_order > 9, 2)", "if(\n  total_of_order > 9,\n  2\n)"],
    ["a_name_longer_than_a_line", "a_name_longer_than_a_line"],
    ["price * quantity - discount *", "price * quantity - discount *"],
])("lays out %s", (formula, text) => {
    expect(layOutFormula(formula, LINE_LENGTH)).toBe(text);
});

test("gives the same formula back from its lines", () => {
    const formula = "round(sqrt((unit_price + 1) ^ 2 * quantity) / -(discount - 3), 2) - 2 ^ -share";
    const condition = "not (a > 1 or -b == 2) and c != 'x  y' or not not d and (a + 1) * 2 <= 3";
    const choice = "2 * if(a > 1 and b, c * 2, not d, if(e, 1, 2), -f)";
    for (const lineLength of [1, 10, 20, 40, 200]) {
        expect(writeOnOneLine(layOutFormula(choice, lineLength))).toBe(choice);
        expect(writeOnOneLine(layOutFormula(formula, lineLength))).toBe(formula);
        expect(writeOnOneLine(layOutFormula(condition, lineLength))).toBe(condition);
    }
});
