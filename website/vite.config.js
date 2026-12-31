import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error type error without @types/node package
import { fileURLToPath } from "node:url";
import manifest from "../package.json" with { type: "json" };

/**
 * Path in the website folder.
 *
 * @param {string} name - Path from this file.
 * @returns {string} Full path.
 */
function resolvePath(name) {
    return fileURLToPath(new URL(name, import.meta.url));
}

/**
 * Images of the page that are outside the website folder, for the dev server. A build finds them by itself.
 *
 * @returns {import("vite").Plugin} Plugin that points their addresses to the files on disk.
 */
function serveOutsideImages() {
    return {
        name: "serve-outside-images",
        apply: "serve",
        transformIndexHtml: (html) =>
            html.replaceAll(/(src|srcset)="\.\.\//g, `$1="/@fs${new URL("..", import.meta.url).pathname}`),
    };
}

export default defineConfig({
    root: resolvePath("."),
    base: "./", // works at any address
    publicDir: resolvePath("../public"),
    plugins: [tailwindcss(), svelte(), serveOutsideImages()],
    define: { "import.meta.env.VITE_VERSION": JSON.stringify(manifest.version) }, // for the download links in index.html
    resolve: {
        // a browser has no Tauri to read the clipboard
        alias: { "@tauri-apps/plugin-clipboard-manager": resolvePath("clipboard.ts") },
    },
    build: {
        outDir: resolvePath("../build-website"),
        emptyOutDir: true,
        chunkSizeWarningLimit: 1100, // the demo holds the whole editor, and loads after the page
        rolldownOptions: { input: [resolvePath("index.html"), resolvePath("demo.html")] },
    },
    server: { fs: { allow: [resolvePath("..")] } }, // the demo uses src/ and examples/
});
