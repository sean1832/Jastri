import { getCurrentWindow } from "@tauri-apps/api/window";

/** Theme that the user picked. "system" is the one of the operating system, also when that changes. */
export type ThemeChoice = "system" | "light" | "dark";

/**
 * Give the window a theme. The page in it follows by itself.
 *
 * @param choice - Theme that the user picked.
 */
export async function setWindowTheme(choice: ThemeChoice): Promise<void> {
    await getCurrentWindow().setTheme(choice === "system" ? null : choice);
}
