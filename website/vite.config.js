import { defineConfig } from "vite";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import tailwindcss from "@tailwindcss/vite";
// @ts-expect-error type error without @types/node package
import { fileURLToPath } from "node:url";

/**
 * Path in the website folder.
 *
 * @param {string} name - Path from this file.
 * @returns {string} Full path.
 */
function resolvePath(name) {
    return fileURLToPath(new URL(name, import.meta.url));
}

export default defineConfig({
    root: resolvePath("."),
    base: "./", // works at any address
    publicDir: resolvePath("../public"),
    plugins: [tailwindcss(), svelte()],
    resolve: {
        // a browser has no Tauri to read the clipboard
        alias: { "@tauri-apps/plugin-clipboard-manager": resolvePath("clipboard.ts") },
    },
    build: {
        outDir: resolvePath("../build-website"),
        emptyOutDir: true,
        chunkSizeWarningLimit: 1100, // the demo holds the whole editor
        rolldownOptions: { input: resolvePath("demo.html") },
    },
    server: { fs: { allow: [resolvePath("..")] } }, // the demo uses src/ and examples/
});
