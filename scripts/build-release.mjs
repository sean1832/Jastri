// Builds the installers for the system that it runs on, and a zip on Windows. Run it with "npm run release", or with
// the tag to check: "npm run release -- v0.1.0".
import { execFileSync } from "node:child_process";
import { copyFileSync, globSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * What to build on one system.
 *
 * @typedef {object} Installers
 * @property {string} system - System in the file names.
 * @property {string} architecture - Processor in the file names.
 * @property {readonly string[]} bundles - Kinds of installers, as Tauri calls them.
 * @property {readonly string[]} endings - File ending of each kind.
 * @property {string} [target] - Rust target. The system itself without one.
 */

const PROJECT_FOLDER = dirname(dirname(fileURLToPath(import.meta.url)));
const TAURI_FOLDER = join(PROJECT_FOLDER, "src-tauri");
const TARGET_FOLDER = process.env.CARGO_TARGET_DIR ?? join(TAURI_FOLDER, "target");
const OUTPUT_FOLDER = join(TARGET_FOLDER, "installers");
const LICENSES_PATH = join(PROJECT_FOLDER, "THIRD_PARTY_LICENSES.txt");

/**
 * Installers of each system, by the name that Node has for it.
 *
 * @type {Readonly<Record<string, Installers>>}
 */
const INSTALLERS = {
    win32: { system: "windows", architecture: process.arch, bundles: ["nsis"], endings: ["-setup.exe"] },
    // one app for Intel and Apple Silicon
    darwin: {
        system: "macos",
        architecture: "universal",
        bundles: ["dmg"],
        endings: [".dmg"],
        target: "universal-apple-darwin",
    },
    linux: {
        system: "linux",
        architecture: process.arch,
        bundles: ["deb", "appimage"],
        endings: [".deb", ".AppImage"],
    },
};

/**
 * Version of the app. Three files hold it, as npm, Tauri, and Cargo each read their own.
 *
 * @returns {string} Version, such as "0.1.0".
 * @throws {Error} When the files differ.
 */
function readVersion() {
    const packageVersion = JSON.parse(readFileSync(join(PROJECT_FOLDER, "package.json"), "utf8")).version;
    const tauriVersion = JSON.parse(readFileSync(join(TAURI_FOLDER, "tauri.conf.json"), "utf8")).version;
    const crateVersion = /^version = "(.+)"/m.exec(readFileSync(join(TAURI_FOLDER, "Cargo.toml"), "utf8"))?.[1];
    if (packageVersion !== tauriVersion || packageVersion !== crateVersion) {
        throw new Error(
            "Version must be the same in package.json, tauri.conf.json, and Cargo.toml. " +
                `They have ${packageVersion}, ${tauriVersion}, and ${crateVersion}.`,
        );
    }
    return packageVersion;
}

/**
 * Run a Node script in the project folder, with its output on screen.
 *
 * @param {string} path - Script, from the project folder.
 * @param {readonly string[]} [parameters] - Options of the script.
 * @throws {Error} When the script stops with an error.
 */
function runScript(path, parameters = []) {
    execFileSync(process.execPath, [join(PROJECT_FOLDER, path), ...parameters], {
        cwd: PROJECT_FOLDER,
        stdio: "inherit",
    });
}

/** @returns {string} Text of the licenses, with the same line breaks on every system. */
function readLicenses() {
    return readFileSync(LICENSES_PATH, "utf8").replaceAll("\r\n", "\n");
}

/**
 * Write a zip with the app for Windows, which runs without installing. It has the same license files as the installer.
 *
 * @param {string} name - File name without ".zip".
 * @returns {string} Path of the zip.
 */
function writeZip(name) {
    const parentFolder = join(TARGET_FOLDER, "zip");
    const folder = join(parentFolder, name); // unpacks into one folder
    rmSync(parentFolder, { recursive: true, force: true });
    mkdirSync(folder, { recursive: true });
    copyFileSync(join(TARGET_FOLDER, "release", "jastri.exe"), join(folder, "jastri.exe"));
    copyFileSync(join(PROJECT_FOLDER, "LICENSE"), join(folder, "LICENSE.txt"));
    copyFileSync(LICENSES_PATH, join(folder, basename(LICENSES_PATH)));

    // the tar of Windows writes zips. The one of Git, which may come first in PATH, does not
    const tarPath = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
    const zipPath = join(OUTPUT_FOLDER, `${name}.zip`);
    execFileSync(tarPath, ["-a", "-c", "-f", zipPath, "-C", parentFolder, name]);
    return zipPath;
}

const installers = INSTALLERS[process.platform];
if (installers === undefined) {
    throw new Error(`System must be one of ${Object.keys(INSTALLERS).join(", ")}. It is ${process.platform}.`);
}

const version = readVersion();
const tag = process.argv[2];
if (tag && tag !== `v${version}`) {
    throw new Error(`Tag must be v${version}, the version in package.json. It is ${tag}.`);
}

const committedLicenses = readLicenses();
runScript("licenses/collect.mjs");
if (readLicenses() !== committedLicenses) {
    throw new Error("THIRD_PARTY_LICENSES.txt must be current. It is now, so commit it and try again.");
}

const targetOptions = installers.target === undefined ? [] : ["--target", installers.target];
runScript("node_modules/@tauri-apps/cli/tauri.js", [
    "build",
    "--bundles",
    installers.bundles.join(","),
    ...targetOptions,
]);

// the folder of Tauri also keeps the installers of older versions
rmSync(OUTPUT_FOLDER, { recursive: true, force: true });
mkdirSync(OUTPUT_FOLDER, { recursive: true });
const bundleFolder = join(TARGET_FOLDER, installers.target ?? "", "release", "bundle");
// Tauri leaves out the system, and names the processor differently on each
const releaseName = `Jastri_${version}_${installers.system}_${installers.architecture}`;
for (const ending of installers.endings) {
    const [path] = globSync(`*/*_${version}_*${ending}`, { cwd: bundleFolder });
    if (path === undefined) {
        throw new Error(`${bundleFolder} must have an installer that ends in ${ending}.`);
    }
    const installerPath = join(OUTPUT_FOLDER, `${releaseName}${ending}`);
    copyFileSync(join(bundleFolder, path), installerPath);
    console.log(`installer=${installerPath}`);
}

if (process.platform === "win32") {
    console.log(`zip=${writeZip(releaseName)}`);
}
