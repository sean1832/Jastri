/** Part of a formula, as the indexes of its first and last token. They stay the same when only spaces change. */
export interface TokenSpan {
    readonly first: number;
    readonly last: number;
}

/** Mistake in a formula, or a value that it cannot calculate with. */
export interface FormulaMistake {
    /** One sentence for the user. */
    readonly message: string;
    /** Part of the formula with the mistake. Undefined for the whole formula. */
    readonly span?: TokenSpan;
}

/** Mistake that stops the reading of a formula, as what comes after it has no clear meaning. */
export class FormulaError extends Error {
    /**
     * @param message - One sentence for the user.
     * @param span - Part with the mistake. Undefined for the whole formula.
     */
    constructor(
        message: string,
        readonly span?: TokenSpan,
    ) {
        super(message);
    }
}
