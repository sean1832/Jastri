// Writes THIRD_PARTY_LICENSES.txt, the licenses of all software inside the app. Run it with "npm run licenses".
import { execFileSync } from "node:child_process";
import { globSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";

/**
 * Software inside the app.
 *
 * @typedef {object} Component
 * @property {string} name - Name with version, such as "svelte 5.63.0".
 * @property {string} license - SPDX expression, such as "MIT OR Apache-2.0".
 * @property {string} link - Web page of the source code.
 * @property {readonly string[]} texts - License texts, at least one.
 */

const LICENSES_FOLDER = dirname(fileURLToPath(import.meta.url));
const PROJECT_FOLDER = dirname(LICENSES_FOLDER);
const OUTPUT_PATH = join(PROJECT_FOLDER, "THIRD_PARTY_LICENSES.txt");
const MANIFEST_PATH = join(PROJECT_FOLDER, "src-tauri", "Cargo.toml");

const TARGETS = ["x86_64-pc-windows-msvc", "x86_64-apple-darwin", "aarch64-apple-darwin", "x86_64-unknown-linux-gnu"];

const LICENSE_FILE = /^(licen[sc]e|copying|copyright|notice|unlicense)/i;
const OTHER_FILE = /\.(rs|json|html|spdx)$/i; // code, or a list of names without a text
const MIT_ALTERNATIVE_FILE = /apache|zlib|unlicense|0bsd/i;

/** Text in this folder for each crate that comes without one. */
const CRATE_TEXTS = new Map([
    ["alloc-stdlib", "alloc-stdlib.txt"],
    ["block2", "objc2.txt"],
    ["clipboard-win", "clipboard-win.txt"],
    ["dispatch2", "objc2.txt"],
    ["dlopen2", "dlopen2.txt"],
    ["objc2", "objc2.txt"],
    ["objc2-app-kit", "objc2.txt"],
    ["objc2-core-foundation", "objc2.txt"],
    ["objc2-core-graphics", "objc2.txt"],
    ["objc2-encode", "objc2.txt"],
    ["objc2-exception-helper", "objc2.txt"],
    ["objc2-foundation", "objc2.txt"],
    ["objc2-quartz-core", "objc2.txt"],
    ["objc2-uniform-type-identifiers", "objc2.txt"],
    ["objc2-web-kit", "objc2.txt"],
    ["webview2-com", "webview2-com.txt"],
    ["webview2-com-sys", "webview2-com.txt"],
]);

/** License of each npm package whose package.json names none. */
const PACKAGE_LICENSES = new Map([["svelte-toolbelt", "MIT"]]);

/** Software that neither npm nor Cargo lists as part of the app. */
const OTHER_COMPONENTS = [
    {
        name: "Codicons, the replace icons",
        license: "CC-BY-4.0",
        link: "https://github.com/microsoft/vscode-codicons",
        path: join(LICENSES_FOLDER, "codicons.txt"),
    },
    {
        name: "Microsoft Edge WebView2 loader, on Windows",
        license: "BSD-3-Clause",
        link: "https://www.nuget.org/packages/Microsoft.Web.WebView2",
        path: join(LICENSES_FOLDER, "webview2-loader.txt"),
    },
    {
        name: "Rust standard library",
        license: "MIT OR Apache-2.0",
        link: "https://github.com/rust-lang/rust",
        path: join(LICENSES_FOLDER, "rust.txt"),
    },
    {
        name: "tailwindcss",
        license: "MIT",
        link: "https://www.npmjs.com/package/tailwindcss",
        path: join(PROJECT_FOLDER, "node_modules", "tailwindcss", "LICENSE"),
    },
    {
        name: "Visual Studio Code, the colors of its default themes",
        license: "MIT",
        link: "https://github.com/microsoft/vscode",
        path: join(LICENSES_FOLDER, "vscode.txt"),
    },
];

/**
 * License text with plain line breaks.
 *
 * @param {string} path - File to read.
 * @returns {string} Text without a byte order mark and without blank lines around it.
 */
function readText(path) {
    return cleanText(readFileSync(path, "utf8"));
}

/**
 * @param {string} text - Text to clean.
 * @returns {string} Text without a byte order mark, trailing spaces, and blank lines around it.
 */
function cleanText(text) {
    return text
        .replace(/^\uFEFF/, "")
        .replace(/[^\S\n]+$/gm, "")
        .replace(/^\n+|\n+$/g, "");
}

/**
 * npm packages in the built app, without those that only build it.
 *
 * @returns {Promise<Component[]>} One component for each package.
 */
async function readPackages() {
    const fileName = "licenses.json";
    const result = await build({
        root: PROJECT_FOLDER,
        logLevel: "error",
        build: { write: false, license: { fileName } },
    });
    const files = [result].flat().flatMap(({ output }) => output);
    const list = files.find((file) => file.fileName === fileName);
    if (list?.type !== "asset") {
        throw new Error("Vite must write a list of licenses.");
    }
    const packages = JSON.parse(Buffer.from(list.source).toString("utf8"));
    return packages.map(({ name, version, identifier, text }) => {
        const license = identifier ?? PACKAGE_LICENSES.get(name);
        if (!text || !license) {
            throw new Error(
                `${name} must have a license and its text. Add the license to ${basename(import.meta.url)}.`,
            );
        }
        const link = `https://www.npmjs.com/package/${name}/v/${version}`;
        return { name: `${name} ${version}`, license, link, texts: [cleanText(text)] };
    });
}

/**
 * Output of a Cargo command.
 *
 * @param {readonly string[]} parameters - Command and its options.
 * @returns {string} What it prints.
 */
function runCargo(parameters) {
    const allParameters = [...parameters, "--locked", "--manifest-path", MANIFEST_PATH];
    return execFileSync("cargo", allParameters, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
}

/**
 * Crates in the built app on any of the systems, without those that only build it.
 *
 * @returns {Component[]} One component for each version of a crate.
 */
function readCrates() {
    const metadata = JSON.parse(runCargo(["metadata", "--format-version", "1"]));
    const folders = new Map();
    for (const { name, version, manifest_path: manifestPath } of metadata.packages) {
        folders.set(`${name} ${version}`, dirname(manifestPath));
    }

    const licenses = new Map();
    for (const target of TARGETS) {
        const options = ["--edges", "normal,no-proc-macro", "--prefix", "none", "--no-dedupe", "--format", "{p}|{l}"];
        const lines = runCargo(["tree", "--target", target, ...options]).split("\n");
        for (const line of lines.filter((text) => text !== "")) {
            const [crate, license] = line.split("|");
            const [name, version] = crate.split(" "); // a local crate has its path behind them
            licenses.set(`${name} ${version.slice(1)}`, license);
        }
    }

    const components = [];
    for (const [key, license] of licenses) {
        const [name, version] = key.split(" ");
        if (name === "jastri") {
            continue;
        }
        const texts = readCrateTexts(name, license, folders.get(key));
        components.push({ name: key, license, link: `https://crates.io/crates/${name}/${version}`, texts });
    }
    return components;
}

/**
 * License texts of a crate.
 *
 * @param {string} name - Name of the crate.
 * @param {string} license - SPDX expression.
 * @param {string} folder - Source code of the crate.
 * @returns {string[]} At least one text. Only the MIT one where the crate offers a choice.
 */
function readCrateTexts(name, license, folder) {
    // code taken from other projects has its license beside it
    const files = globSync(["*", "src/**/*", "protocols/**/*"], { cwd: folder, withFileTypes: true });
    const licenseFiles = files.filter((file) => {
        return file.isFile() && LICENSE_FILE.test(file.name) && !OTHER_FILE.test(file.name);
    });
    const licensePaths = licenseFiles.map((file) => join(file.parentPath, file.name)).toSorted();
    const isChoice = /\bMIT\b/.test(license) && /\bOR\b|\//.test(license);
    const hasMitFile = licensePaths.some((path) => /mit/i.test(basename(path)));
    const pickedPaths = licensePaths.filter((path) => {
        return !(isChoice && hasMitFile && MIT_ALTERNATIVE_FILE.test(basename(path)));
    });
    if (pickedPaths.length > 0) {
        return pickedPaths.map((path) => readText(path));
    }
    const ownText = CRATE_TEXTS.get(name);
    if (ownText === undefined) {
        throw new Error(`${name} must have a license text. Add one to the licenses folder and to CRATE_TEXTS.`);
    }
    return [readText(join(LICENSES_FOLDER, ownText))];
}

/**
 * Whole text of the file. Software with the same license text shares one section.
 *
 * @param {readonly Component[]} components - Software to list.
 * @returns {string} Text that is the same on every system.
 */
function buildReport(components) {
    const sections = new Map();
    for (const component of components.toSorted((one, other) => compareNames(one.name, other.name))) {
        for (const text of component.texts) {
            const key = text.replace(/\s+/g, " "); // many texts differ only in their line breaks
            const section = sections.get(key) ?? { text, components: new Set() };
            section.components.add(component);
            sections.set(key, section);
        }
    }

    const parts = [
        "Third-party licenses\n\n" +
            "Jastri contains the software below, on some systems or on all of them. Each text applies to the names above it.\n" +
            'This file is made by "npm run licenses".',
    ];
    for (const section of sections.values()) {
        const names = [...section.components].map(({ name, license, link }) => `${name} (${license})\n    ${link}`);
        parts.push(`${"=".repeat(80)}\n${names.join("\n")}\n${"-".repeat(80)}\n\n${section.text}`);
    }
    return `${parts.join("\n\n")}\n`;
}

/**
 * @param {string} one - First name.
 * @param {string} other - Second name.
 * @returns {number} Below 0 when the first name goes first. It does not depend on the language of the system.
 */
function compareNames(one, other) {
    if (one === other) {
        return 0;
    }
    return one < other ? -1 : 1;
}

const packages = await readPackages();
const crates = readCrates();
const others = OTHER_COMPONENTS.map(({ path, ...component }) => ({ ...component, texts: [readText(path)] }));
const report = buildReport([...packages, ...crates, ...others]);
writeFileSync(OUTPUT_PATH, report);
console.log(`packages=${packages.length} crates=${crates.length} others=${others.length} characters=${report.length}`);
