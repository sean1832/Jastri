import { roundOff } from "./rounding-error";

/** What a function takes as an argument. */
export interface ArgumentType {
    /** Words after "must be", for messages and hints. */
    readonly requirement: string;
    /** Whether a number fits. */
    readonly accepts: (number: number) => boolean;
}

/** Value that a function takes. */
export interface Parameter {
    readonly name: string;
    readonly type: ArgumentType;
    /** Value when the argument is left out. Undefined for one that the function needs. Those come first. */
    readonly defaultValue?: number;
}

/** Function that a formula can use, with all that the app knows about it. */
export interface FormulaFunction {
    /** Name in lowercase. */
    readonly name: string;
    readonly parameters: readonly Parameter[];
    /** Paragraphs for the user. What the types require is added to them. */
    readonly description: readonly string[];
    /** Right use, for messages. */
    readonly example: string;
    /** Gives the result. It gets one number for each parameter, and each fits its type. */
    readonly calculate: (...numbers: number[]) => number;
}

/** Any number. */
export const ANY_NUMBER: ArgumentType = { requirement: "a number", accepts: () => true };

const NON_NEGATIVE_NUMBER: ArgumentType = { requirement: "0 or more", accepts: (number) => number >= 0 };

const DECIMAL_COUNT: ArgumentType = {
    requirement: "an integer in [0, 15]",
    accepts: (number) => Number.isInteger(number) && number >= 0 && number <= 15,
};

/** Functions that a formula can use. A new one needs an entry here, and nothing elsewhere. */
export const FUNCTIONS: readonly FormulaFunction[] = [
    {
        name: "sqrt",
        parameters: [{ name: "x", type: NON_NEGATIVE_NUMBER }],
        description: ["Return the square root of x."],
        example: "sqrt(16)",
        calculate: (x) => Math.sqrt(x),
    },
    {
        name: "round",
        parameters: [
            { name: "number", type: ANY_NUMBER },
            { name: "decimals", type: DECIMAL_COUNT, defaultValue: 0 },
        ],
        description: [
            "Round a number to a given precision in decimal digits.",
            "The return value is a whole number if decimals is omitted. Halves round away from zero, so 2.5 becomes 3.",
        ],
        example: "round(total, 2)",
        calculate(number, decimals) {
            const scale = 10 ** decimals;
            const scaled = Math.abs(number) * scale;
            if (scaled >= Number.MAX_SAFE_INTEGER) {
                return number; // a double this large has no more decimals to drop
            }
            const rounded = Math.round(roundOff(scaled)); // 1.005 * 100 is 100.49999999999999
            return (Math.sign(number) * rounded) / scale;
        },
    },
];

/**
 * Function with a name.
 *
 * @param name - Name as typed. The case does not matter.
 * @returns Function. Undefined when there is none.
 */
export function findFunction(name: string): FormulaFunction | undefined {
    const lowerName = name.toLowerCase();
    return FUNCTIONS.find((known) => known.name === lowerName);
}

/**
 * Parameters of a function, for the user.
 *
 * @param parameters - Parameters in order.
 * @returns Names in parentheses, such as `(number, decimals = 0)`. One with a default value can be left out.
 */
export function writeParameters(parameters: readonly Parameter[]): string {
    return `(${parameters.map(writeParameter).join(", ")})`;
}

/**
 * One parameter of a function, for the user.
 *
 * @param parameter - Parameter to write.
 * @returns Name, with the default value if it has one.
 */
export function writeParameter({ name, defaultValue }: Parameter): string {
    return defaultValue === undefined ? name : `${name} = ${defaultValue}`;
}
