const HEX = /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i;
const HEX_START = /^(?:#[\da-f]{0,7})?$/i;

const CHANNEL = "\\s*(\\d{1,3})\\s*";
const OPACITY = "\\s*(\\d*\\.?\\d+%?)\\s*";
const RGB_WITH_COMMAS = new RegExp(`^rgba?\\(${CHANNEL},${CHANNEL},${CHANNEL}(?:,${OPACITY})?\\)$`, "i");
const RGB_WITH_SPACES = new RegExp(`^rgba?\\(\\s*(\\d{1,3})\\s+(\\d{1,3})\\s+(\\d{1,3})\\s*(?:/${OPACITY})?\\)$`, "i");
const RGB_START = /^r(?:g(?:b(?:a?(?:\([\d\s,./%]*)?)?)?)?$/i;

/** A color by hue, saturation and brightness, as a color picker shows it. */
export interface Color {
    /** 0 to 360 degrees. */
    readonly hue: number;
    /** 0 to 1. */
    readonly saturation: number;
    /** 0 to 1. */
    readonly brightness: number;
    /** 0 to 1. */
    readonly opacity: number;
}

/** The red, green and blue of a color, each a whole number from 0 to 255. */
export interface Channels {
    readonly red: number;
    readonly green: number;
    readonly blue: number;
}

/** How a color is written. */
export interface ColorNotation {
    /** `#3994bc`, `rgb(57, 148, 188)`, or `rgb(57 148 188)`. */
    readonly form: "hex" | "rgbWithCommas" | "rgbWithSpaces";
    /** Whether hex digits are `A` to `F` instead of `a` to `f`. */
    readonly isUpperCase: boolean;
    /** Whether an RGB form names the opacity of an opaque color too, as in `rgba(57, 148, 188, 1)`. */
    readonly hasOpacity: boolean;
}

/**
 * Whether a text is a color in hex or RGB form.
 *
 * @param text - Text to check.
 * @returns True for `#3994bc` with 3, 4, 6 or 8 digits, and for `rgb()` or `rgba()` with commas or spaces.
 */
export function isColorText(text: string): boolean {
    return readColor(text) !== null;
}

/**
 * Whether more typing can turn a text into a color.
 *
 * @param text - Text to check.
 * @returns True for the start of a color, such as `#39` or `rgb(57,`, and for an empty text.
 */
export function isColorStart(text: string): boolean {
    return HEX_START.test(text) || RGB_START.test(text);
}

/**
 * Color of a text.
 *
 * @param text - Text such as `#3994bc80` or `rgba(57, 148, 188, 0.5)`.
 * @returns Color, null for a text in another form. A gray has the hue 0.
 */
export function readColor(text: string): Color | null {
    if (HEX.test(text)) {
        const digits = text.slice(1);
        const isShort = digits.length <= 4; // #fc0 stands for #ffcc00
        const pairs = isShort ? [...digits].map((digit) => digit + digit) : (digits.match(/../g) ?? []);
        const [red, green, blue, opacity = 255] = pairs.map((pair) => parseInt(pair, 16));
        return { ...fromChannels({ red, green, blue }), opacity: opacity / 255 };
    }
    const match = RGB_WITH_COMMAS.exec(text) ?? RGB_WITH_SPACES.exec(text);
    if (match === null) {
        return null;
    }
    const [red, green, blue] = match.slice(1, 4).map(Number);
    const opacityText = match[4] ?? "1";
    const opacity = opacityText.endsWith("%") ? parseFloat(opacityText) / 100 : Number(opacityText);
    if (Math.max(red, green, blue) > 255 || opacity > 1) {
        return null;
    }
    return { ...fromChannels({ red, green, blue }), opacity };
}

/**
 * Notation of a text.
 *
 * @param text - Text of a color.
 * @returns Its notation, lowercase hex for a text that is not a color.
 */
export function findColorNotation(text: string): ColorNotation {
    const match = RGB_WITH_COMMAS.exec(text) ?? RGB_WITH_SPACES.exec(text);
    if (match === null) {
        return { form: "hex", isUpperCase: HEX.test(text) && /[A-F]/.test(text), hasOpacity: false };
    }
    const form = text.includes(",") ? "rgbWithCommas" : "rgbWithSpaces";
    return { form, isUpperCase: false, hasOpacity: match[4] !== undefined };
}

/**
 * Text of a color.
 *
 * @param color - Color to write.
 * @param notation - Form to write it in.
 * @returns Text such as `#3994bc` or `rgb(57, 148, 188)`, with the opacity when the color is not fully opaque.
 */
export function writeColor(color: Color, notation: ColorNotation): string {
    const { red, green, blue } = toChannels(color);
    if (notation.form === "hex") {
        const opacity = Math.round(color.opacity * 255);
        const numbers = opacity === 255 ? [red, green, blue] : [red, green, blue, opacity];
        const digits = numbers.map((number) => number.toString(16).padStart(2, "0")).join("");
        return `#${notation.isUpperCase ? digits.toUpperCase() : digits}`;
    }
    const opacity = Number(color.opacity.toFixed(3));
    const isOpacityNamed = opacity < 1 || notation.hasOpacity;
    if (notation.form === "rgbWithSpaces") {
        return `rgb(${red} ${green} ${blue}${isOpacityNamed ? ` / ${opacity}` : ""})`;
    }
    return isOpacityNamed ? `rgba(${red}, ${green}, ${blue}, ${opacity})` : `rgb(${red}, ${green}, ${blue})`;
}

/**
 * Red, green and blue of a color.
 *
 * @param color - Color to convert.
 * @returns Whole numbers from 0 to 255.
 */
export function toChannels({ hue, saturation, brightness }: Color): Channels {
    // https://en.wikipedia.org/wiki/HSL_and_HSV#HSV_to_RGB_alternative
    const [red, green, blue] = [5, 3, 1].map((offset) => {
        const position = (offset + hue / 60) % 6;
        const share = brightness - brightness * saturation * Math.max(0, Math.min(position, 4 - position, 1));
        return Math.round(share * 255);
    });
    return { red, green, blue };
}

/**
 * Hue, saturation and brightness of red, green and blue.
 *
 * @param channels - Whole numbers from 0 to 255.
 * @returns Parts of a color. A gray has the hue 0.
 */
export function fromChannels({ red, green, blue }: Channels): Omit<Color, "opacity"> {
    // https://en.wikipedia.org/wiki/HSL_and_HSV#From_RGB
    const highest = Math.max(red, green, blue);
    const chroma = highest - Math.min(red, green, blue);
    const saturation = highest === 0 ? 0 : chroma / highest;
    return { hue: findHue({ red, green, blue }, highest, chroma), saturation, brightness: highest / 255 };
}

function findHue({ red, green, blue }: Channels, highest: number, chroma: number): number {
    if (chroma === 0) {
        return 0;
    }
    if (highest === red) {
        return 60 * (((green - blue) / chroma + 6) % 6);
    }
    if (highest === green) {
        return 60 * ((blue - red) / chroma + 2);
    }
    return 60 * ((red - green) / chroma + 4);
}
