import { openUrl } from "@tauri-apps/plugin-opener";

const PROJECT_PAGE = "https://github.com/sean1832/Jastri";

/**
 * Open a web page in the browser.
 *
 * @param url - Address in its standard form. `capabilities/default.json` allows only `http` and `https`.
 * @throws When the address is not allowed, or the system has no browser for it.
 */
export function openWebPage(url: string): Promise<void> {
    return openUrl(url);
}

/** Open the GitHub page of Jastri in the browser. */
export function openProjectPage(): Promise<void> {
    return openUrl(PROJECT_PAGE);
}

/** Open the list of versions in the browser. */
export function openReleasesPage(): Promise<void> {
    return openUrl(`${PROJECT_PAGE}/releases`);
}

/**
 * Open the form for a bug report in the browser. The user fills in the rest and sends it there.
 *
 * @param system - Version of the app and the system, for the field "system" of `bug_report.yml`.
 */
export function openNewIssue(system: string): Promise<void> {
    return openUrl(`${PROJECT_PAGE}/issues/new?template=bug_report.yml&system=${encodeURIComponent(system)}`);
}
