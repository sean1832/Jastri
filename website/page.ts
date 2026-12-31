type Theme = "light" | "dark";

/** System with one main installer, as named on the page. */
type InstallerSystem = "Windows" | "macOS";

// null for Linux, which has two files, and for phones and tablets
function findSystem(): InstallerSystem | null {
    const { userAgent, maxTouchPoints } = navigator;
    if (userAgent.includes("Windows NT")) {
        return "Windows";
    }
    const isTablet = maxTouchPoints > 1; // an iPad says that it is a Mac
    if (userAgent.includes("Macintosh") && !isTablet) {
        return "macOS";
    }
    return null;
}

// without a known system, the button leads to the list of files
function linkHeroButton(): void {
    const system = findSystem();
    const button = document.querySelector<HTMLAnchorElement>("#hero-download");
    const installer = document.querySelector<HTMLAnchorElement>(`[data-system="${system}"]`);
    if (button === null || installer === null) {
        return;
    }
    button.href = installer.href;
    button.textContent = `Download for ${system}`;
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

linkHeroButton();
setUpThemeSwitch();
