import { expect, test } from "vitest";
import {
    findColorNotation,
    fromChannels,
    isColorStart,
    isColorText,
    readColor,
    toChannels,
    writeColor,
} from "./color-text";

test.each([
    "#3994bc",
    "#3994BC",
    "#fc0",
    "#fc08",
    "#3994bc80",
    "rgb(57, 148, 188)",
    "rgba(57,148,188,.5)",
    "RGB( 57 148 188 / 50% )",
])("takes %s for a color", (text) => {
    expect(isColorText(text)).toBe(true);
});

test.each([
    "",
    "red",
    "3994bc",
    "#",
    "#39",
    "#3994b",
    "#3994bc800",
    "#ggg",
    "#fc0\n",
    "rgb(256, 0, 0)",
    "rgb(1, 2)",
    "rgb(1, 2 3)",
    "rgba(1, 2, 3, 1.5)",
    "rgba(1, 2, 3, 101%)",
    "rgb(123)",
])("does not take %j for a color", (text) => {
    expect(isColorText(text)).toBe(false);
});

test.each(["", "#", "#39", "#3994bc8", "r", "rgb", "rgba(", "rgb(57, 14"])("takes %j for the start", (text) => {
    expect(isColorStart(text)).toBe(true);
});

test.each(["red", "39", "#g", "#3994bc800", "rgb(300, 0, 0)", "rgbx"])("does not take %j for the start", (text) => {
    expect(isColorStart(text)).toBe(false);
});

test.each([
    ["#ff0000", { hue: 0, saturation: 1, brightness: 1, opacity: 1 }],
    ["#00ff00", { hue: 120, saturation: 1, brightness: 1, opacity: 1 }],
    ["rgb(0 0 255 / 50%)", { hue: 240, saturation: 1, brightness: 1, opacity: 0.5 }],
    ["rgba(255, 255, 255, 0.25)", { hue: 0, saturation: 0, brightness: 1, opacity: 0.25 }],
    ["#00000000", { hue: 0, saturation: 0, brightness: 0, opacity: 0 }],
])("reads %s", (text, expected) => {
    expect(readColor(text)).toEqual(expected);
});

test("keeps the red, green and blue of every color it converts", () => {
    const numbers = Array.from({ length: 18 }, (_, index) => index * 15);
    const changed = numbers
        .flatMap((red) => numbers.flatMap((green) => numbers.map((blue) => ({ red, green, blue }))))
        .filter((channels) => {
            const { red, green, blue } = toChannels({ ...fromChannels(channels), opacity: 1 });
            return red !== channels.red || green !== channels.green || blue !== channels.blue;
        });
    expect(changed).toEqual([]);
});

test.each([
    ["#fc0", "#ffcc00"],
    ["#fc08", "#ffcc0088"],
    ["#3994BC", "#3994BC"],
    ["#3994bcff", "#3994bc"],
    ["#3994bc80", "#3994bc80"],
    ["rgb(57,148,188)", "rgb(57, 148, 188)"],
    ["rgba(57, 148, 188, 1)", "rgba(57, 148, 188, 1)"],
    ["rgba(57, 148, 188, 0.125)", "rgba(57, 148, 188, 0.125)"],
    ["rgb(57 148 188)", "rgb(57 148 188)"],
    ["rgb(57 148 188 / 50%)", "rgb(57 148 188 / 0.5)"],
])("writes %s in its own notation, as %s", (text, expected) => {
    expect(rewrite(text, 1)).toBe(expected);
});

test.each([
    ["#3994bc", "#3994bc80"],
    ["rgb(57, 148, 188)", "rgba(57, 148, 188, 0.5)"],
    ["rgb(57 148 188)", "rgb(57 148 188 / 0.5)"],
])("adds the opacity to %s", (text, expected) => {
    expect(rewrite(text, 0.5)).toBe(expected);
});

test("writes hex for a text that is no color", () => {
    const red = { hue: 360, saturation: 1, brightness: 1, opacity: 1 };
    expect(writeColor(red, findColorNotation("RED"))).toBe("#ff0000");
});

function rewrite(text: string, opacityShare: number): string {
    const color = readColor(text);
    if (color === null) {
        throw new Error(`Text must be a color: ${text}.`);
    }
    return writeColor({ ...color, opacity: color.opacity * opacityShare }, findColorNotation(text));
}
