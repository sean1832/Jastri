type Theme = "light" | "dark";

/** System that the app runs on, as named on the page. */
type AppSystem = "Windows" | "macOS" | "Linux";

// null for phones, tablets, and others that the app does not run on
function findSystem(): AppSystem | null {
    const { userAgent, maxTouchPoints } = navigator;
    if (userAgent.includes("Windows NT")) {
        return "Windows";
    }
    if (maxTouchPoints > 1) {
        return null; // an iPad says that it is a Mac, an Android tablet that it is Linux
    }
    if (userAgent.includes("Macintosh")) {
        return "macOS";
    }
    if (userAgent.includes("Linux x86_64")) {
        return "Linux";
    }
    return null;
}

// without a known system, the button leads to the list of files
function showHeroButtons(): void {
    const buttons = document.querySelector("#hero-download");
    const installers = document.querySelectorAll<HTMLAnchorElement>(`[data-system="${findSystem()}"]`);
    if (buttons === null || installers.length === 0) {
        return;
    }
    buttons.replaceChildren();
    for (const installer of installers) {
        const button = document.createElement("a");
        button.className = "button";
        button.href = installer.href;
        button.textContent = installer.dataset.heroText ?? "Download";
        buttons.append(button);
    }
}

// index.html sets the first theme
function setUpThemeSwitch(): void {
    const page = document.documentElement;
    const button = document.querySelector<HTMLButtonElement>("#theme-switch");
    const systemDark = matchMedia("(prefers-color-scheme: dark)");

    function findSystemTheme(): Theme {
        return systemDark.matches ? "dark" : "light";
    }

    function showTheme(theme: Theme): void {
        page.dataset.theme = theme;
        button?.setAttribute("aria-pressed", String(theme === "dark"));
    }

    function switchTheme(): void {
        const theme = page.dataset.theme === "dark" ? "light" : "dark";
        showTheme(theme);
        if (theme === findSystemTheme()) {
            localStorage.removeItem("theme"); // follows the system again
            return;
        }
        localStorage.setItem("theme", theme);
    }

    showTheme(page.dataset.theme === "dark" ? "dark" : "light");
    button?.addEventListener("click", switchTheme);
    systemDark.addEventListener("change", () => {
        if (localStorage.getItem("theme") === null) {
            showTheme(findSystemTheme());
        }
    });
}

showHeroButtons();
setUpThemeSwitch();
