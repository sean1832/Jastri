import type { Template } from "../document/template";

/**
 * Reason a template cannot have a name.
 *
 * @param name - Name to check.
 * @param otherTemplates - Templates of the file, without the one that gets the name.
 * @returns Message for the user, null when the name fits.
 */
export function findTemplateNameProblem(name: string, otherTemplates: readonly Template[]): string | null {
    if (name === "") {
        return "Name must have a value.";
    }
    const isTaken = otherTemplates.some((template) => template.name === name);
    return isTaken ? "Name must be unique among templates." : null;
}
