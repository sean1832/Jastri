import { version } from "../../../package.json";
import { readSystemInfo } from "../disk/system-info";

/** One fact about the app or the system. */
export interface AboutRow {
    readonly label: string;
    readonly value: string;
}

/**
 * Version of the app, and the system that it runs on.
 *
 * @returns Rows for a report about a problem. Only the version when the system cannot be read.
 */
export async function readAboutRows(): Promise<AboutRow[]> {
    const rows: AboutRow[] = [{ label: "Version", value: version }];
    try {
        const { system, architecture, webViewVersion, tauriVersion } = await readSystemInfo();
        rows.push(
            { label: "System", value: `${system}, ${architecture}` },
            { label: "Web view", value: webViewVersion ?? "unknown" },
            { label: "Runtime", value: `Tauri ${tauriVersion}` },
        );
    } catch {
        // the version alone still helps
    }
    return rows;
}

/**
 * Rows as text, for the clipboard.
 *
 * @param rows - Rows from `readAboutRows`.
 * @returns One line for the app, then one for each row.
 */
export function buildAboutText(rows: readonly AboutRow[]): string {
    return ["About Jastri", ...rows.map(({ label, value }) => `${label}: ${value}`)].join("\n");
}

/**
 * Start of a new issue, for the user to fill in.
 *
 * @param rows - Rows from `readAboutRows`.
 * @returns Markdown with a heading for each answer.
 */
export function buildIssueText(rows: readonly AboutRow[]): string {
    const headings = ["What happened", "What should happen", "Steps to see it"];
    const sections = headings.map((heading) => `### ${heading}\n\n\n`);
    return `${sections.join("\n")}\n### System\n\n\`\`\`\n${buildAboutText(rows)}\n\`\`\`\n`;
}
