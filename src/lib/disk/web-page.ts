import { openUrl } from "@tauri-apps/plugin-opener";

const PROJECT_PAGE = "https://github.com/sean1832/Jastri"; // the only page allowed in capabilities/default.json

/** Open the GitHub page of Jastri in the browser. */
export function openProjectPage(): Promise<void> {
    return openUrl(PROJECT_PAGE);
}
