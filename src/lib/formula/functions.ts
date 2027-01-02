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

/** What the user reads about a function. */
interface FunctionGuide {
    /** Name in lowercase. */
    readonly name: string;
    /** Paragraphs for the user. What the arguments must be is added to them. */
    readonly description: readonly string[];
    /** Right use, for messages. */
    readonly example: string;
}

/** Function that a formula can use, with all that the app knows about it. */
export interface FormulaFunction extends FunctionGuide {
    readonly parameters: readonly Parameter[];
    /** Gives the result. It gets one number for each parameter, and each fits its type. */
    readonly calculate: (...numbers: number[]) => number;
}

/** The `if`, which is a part of the language. It calculates only the result that it takes. */
export interface IfFunction extends FunctionGuide {
    readonly calculate?: undefined;
}

/** One argument of a function, for the user. */
export interface ArgumentNote {
    readonly name: string;
    /** What it is when it is left out. Undefined for one that the function needs. */
    readonly defaultText?: string;
    /** Words after "must be". Undefined when any value of the right type fits. */
    readonly requirement?: string;
}

const ANY_NUMBER: ArgumentType = { requirement: "a number", accepts: () => true };

const NON_NEGATIVE_NUMBER: ArgumentType = { requirement: "0 or more", accepts: (number) => number >= 0 };

const DECIMAL_COUNT: ArgumentType = {
    requirement: "an integer in [0, 15]",
    accepts: (number) => Number.isInteger(number) && number >= 0 && number <= 15,
};

/** The only `if`. */
export const IF_FUNCTION: IfFunction = {
    name: "if",
    description: [
        "Return the result after the first condition that is true, or the else when none is.",
        "More conditions go before the else, each with its result.",
    ],
    example: "if(isMember, 10, 0)",
};

/** Functions that a formula can use beside `if`. A new one needs an entry here, and nothing elsewhere. */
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
export function findFunction(name: string): FormulaFunction | IfFunction | undefined {
    const lowerName = name.toLowerCase();
    return lowerName === IF_FUNCTION.name ? IF_FUNCTION : FUNCTIONS.find((known) => known.name === lowerName);
}

/**
 * Arguments that a function takes, for the user.
 *
 * @param definition - Function to look at.
 * @param argumentCount - Number of arguments that the formula has. An `if` has a condition and a result for every two.
 * @returns Arguments in order.
 */
export function describeArguments(
    definition: FormulaFunction | IfFunction,
    argumentCount: number,
): readonly ArgumentNote[] {
    if (definition.calculate !== undefined) {
        return definition.parameters.map(({ name, type, defaultValue }) => ({
            name,
            defaultText: defaultValue === undefined ? undefined : String(defaultValue),
            requirement: type === ANY_NUMBER ? undefined : type.requirement,
        }));
    }
    const caseCount = Math.max(1, Math.floor(argumentCount / 2));
    const cases = Array.from({ length: caseCount }, (): ArgumentNote[] => [
        { name: "condition", requirement: "true or false" },
        { name: "result" },
    ]);
    return [...cases.flat(), { name: "else", defaultText: "blank" }];
}

/**
 * Arguments of a function with the fewest that show its form, for the user.
 *
 * @param definition - Function to look at.
 * @returns Names in parentheses, such as `(number, decimals = 0)`. One with a default can be left out.
 */
export function writeArguments(definition: FormulaFunction | IfFunction): string {
    return `(${describeArguments(definition, 0).map(writeArgument).join(", ")})`;
}

/**
 * One argument of a function, for the user.
 *
 * @param argument - Argument to write.
 * @returns Name, with the default if it has one.
 */
export function writeArgument({ name, defaultText }: ArgumentNote): string {
    return defaultText === undefined ? name : `${name} = ${defaultText}`;
}
