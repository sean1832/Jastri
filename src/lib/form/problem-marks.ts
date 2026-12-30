import type { FoundProblem } from "../document/problems";

/** What the rows show of the problems in the list. A box finds the other problems of its value by itself. */
export interface ProblemMarks {
    /** Ids of the objects and lists with a problem inside. */
    readonly holderIds: ReadonlySet<number>;
    /** Messages of the values that another item of their list has too, by the id of the value. */
    readonly repeatMessages: ReadonlyMap<number, string>;
}

/**
 * Marks for the rows of a file.
 *
 * @param problems - Problems of the file.
 * @returns Marks.
 */
export function buildProblemMarks(problems: readonly FoundProblem[]): ProblemMarks {
    const holderIds = new Set<number>();
    const repeatMessages = new Map<number, string>();
    for (const { message, valueId, isRepeatedValue, containerIds } of problems) {
        for (const id of containerIds) {
            holderIds.add(id);
        }
        if (isRepeatedValue && valueId !== undefined) {
            repeatMessages.set(valueId, message);
        }
    }
    return { holderIds, repeatMessages };
}
