import type { Field, GroupValue } from "../document/value";

/** Message for a name that another field of the group has. */
export const REPEATED_NAME_MESSAGE = "Name must be unique in its object.";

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
    return isTaken ? REPEATED_NAME_MESSAGE : null;
}

/**
 * Name for a new field, until the user types one.
 *
 * @param group - Group that gets the field.
 * @param start - Name to use when it is free, and to number when it is taken.
 * @returns Name that no field in the group has.
 */
export function buildNewName(group: GroupValue, start = "new_field"): string {
    return buildNewNames(group, [start])[0];
}

/**
 * Names for several new fields.
 *
 * @param group - Group that gets the fields.
 * @param starts - Names to use when they are free, and to number when they are taken.
 * @returns Names in the same order, each different and none in the group.
 */
export function buildNewNames(group: GroupValue, starts: readonly string[]): readonly string[] {
    const takenNames = new Set(group.fields.map((field) => field.key));
    return starts.map((start) => {
        let name = start;
        for (let number = 2; takenNames.has(name); number++) {
            name = `${start}_${number}`;
        }
        takenNames.add(name);
        return name;
    });
}
