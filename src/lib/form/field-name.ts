import type { Field, GroupValue } from "../document/value";

/**
 * Reason a field cannot have a name.
 *
 * @param name - Name to check.
 * @param field - Field to rename.
 * @param group - Group that holds the field.
 * @returns Message for the user, null when the name fits.
 */
export function findNameProblem(name: string, field: Field, group: GroupValue): string | null {
    if (name === "") {
        return "Name must have a value.";
    }
    const isTaken = group.fields.some((other) => other.key === name && other.value.id !== field.value.id);
    return isTaken ? "Name must be unique in its group." : null;
}
