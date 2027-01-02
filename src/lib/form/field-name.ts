import type { Field, ObjectValue } from "../document/value";

/** Message for a name that another field of the object has. */
export const REPEATED_NAME_MESSAGE = "Name must be unique in its object.";

/**
 * Reason a field cannot have a name.
 *
 * @param name - Name to check.
 * @param field - Field to rename.
 * @param object - Object that holds the field.
 * @returns Message for the user, null when the name fits.
 */
export function findNameProblem(name: string, field: Field, object: ObjectValue): string | null {
    const otherFields = object.fields.filter((other) => other.value.id !== field.value.id);
    return findTakenNameProblem(name, new Set(otherFields.map(({ key }) => key)));
}

/**
 * Reason a field cannot have a name, when the names of the other fields are known.
 *
 * @param name - Name to check.
 * @param takenNames - Names of the other fields.
 * @returns Message for the user, null when the name fits.
 */
export function findTakenNameProblem(name: string, takenNames: ReadonlySet<string>): string | null {
    if (name === "") {
        return "Name must have a value.";
    }
    return takenNames.has(name) ? REPEATED_NAME_MESSAGE : null;
}

/**
 * Name for a new field, until the user types one.
 *
 * @param object - Object that gets the field.
 * @param start - Name to use when it is free, and to number when it is taken.
 * @returns Name that no field in the object has.
 */
export function buildNewName(object: ObjectValue, start = "new_field"): string {
    return buildNewNames(object, [start])[0];
}

/**
 * Names for several new fields.
 *
 * @param object - Object that gets the fields.
 * @param starts - Names to use when they are free, and to number when they are taken.
 * @returns Names in the same order, each different and none in the object.
 */
export function buildNewNames(object: ObjectValue, starts: readonly string[]): readonly string[] {
    const takenNames = new Set(object.fields.map((field) => field.key));
    return starts.map((start) => {
        let name = start;
        for (let number = 2; takenNames.has(name); number++) {
            name = `${start}_${number}`;
        }
        takenNames.add(name);
        return name;
    });
}
