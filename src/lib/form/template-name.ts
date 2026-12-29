import type { Template } from "../document/template";

/**
 * Reason a new template cannot have a name.
 *
 * @param name - Name to check.
 * @param templates - Templates of the file.
 * @returns Message for the user, null when the name fits.
 */
export function findTemplateNameProblem(name: string, templates: readonly Template[]): string | null {
    if (name === "") {
        return "Name must have a value.";
    }
    const isTaken = templates.some((template) => template.name === name);
    return isTaken ? "Name must be unique among templates." : null;
}
