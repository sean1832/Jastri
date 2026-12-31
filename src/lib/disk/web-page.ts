import { openUrl } from "@tauri-apps/plugin-opener";

const PROJECT_PAGE = "https://github.com/sean1832/Jastri"; // capabilities/default.json allows it and the pages below

/** Open the GitHub page of Jastri in the browser. */
export function openProjectPage(): Promise<void> {
    return openUrl(PROJECT_PAGE);
}

/** Open the list of versions in the browser. */
export function openReleasesPage(): Promise<void> {
    return openUrl(`${PROJECT_PAGE}/releases`);
}

/**
 * Open a new issue in the browser. The user reads and sends it there.
 *
 * @param text - Markdown to start with.
 */
export function openNewIssue(text: string): Promise<void> {
    return openUrl(`${PROJECT_PAGE}/issues/new?body=${encodeURIComponent(text)}`);
}
