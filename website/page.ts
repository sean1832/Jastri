/** Part of the screen to leave out above and below the middle, where a section is lit. */
const MIDDLE_MARGIN = "-55% 0px -35% 0px";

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

// the demo at the top opens first, as they all compete for the same processor
function loadDemosInTurn(): void {
    const heroDemo = document.querySelector<HTMLIFrameElement>("#hero-demo");
    const demos = document.querySelectorAll<HTMLIFrameElement>("iframe[data-src]");

    async function loadOthers(): Promise<void> {
        const animations = heroDemo?.getAnimations() ?? [];
        await Promise.allSettled(animations.map(({ finished }) => finished)); // the slide stays smooth
        for (const demo of demos) {
            demo.src = demo.dataset.src ?? "";
        }
    }

    if (heroDemo?.classList.contains("is-ready")) {
        void loadOthers();
        return;
    }
    heroDemo?.addEventListener("load", () => void loadOthers(), { once: true });
}

// one section at a time is lit. The demos of the others are inert: style.css dims them, and Demo.svelte stops them
function lightSections(): void {
    const sections = document.querySelectorAll(".features article");
    const middleSections = new Set<Element>(); // in the order that they came to the middle

    function light(litSection: Element | undefined): void {
        for (const section of sections) {
            const demo = section.querySelector("iframe");
            demo?.toggleAttribute("inert", section !== litSection);
            if (section !== litSection && demo === document.activeElement) {
                demo?.blur(); // or keys would still go to it
            }
        }
    }

    function updateSections(entries: readonly IntersectionObserverEntry[]): void {
        for (const { target, isIntersecting } of entries) {
            middleSections.delete(target);
            if (isIntersecting) {
                middleSections.add(target);
            }
        }
        if (middleSections.size > 0) {
            light([...middleSections].at(-1)); // in the gap between two, the last one stays lit
        }
    }

    light(undefined);
    const observer = new IntersectionObserver(updateSections, { rootMargin: MIDDLE_MARGIN });
    for (const section of sections) {
        observer.observe(section);
    }
}

showHeroButtons();
loadDemosInTurn();
lightSections();
setUpThemeSwitch();
