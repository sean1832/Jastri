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

/**
 * Name for a new field, until the user types one.
 *
 * @param group - Group that gets the field.
 * @param start - Name to use when it is free, and to number when it is taken.
 * @returns Name that no field in the group has.
 */
export function buildNewName(group: GroupValue, start = "new_field"): string {
    const takenNames = new Set(group.fields.map((field) => field.key));
    let name = start;
    for (let number = 2; takenNames.has(name); number++) {
        name = `${start}_${number}`;
    }
    return name;
}
