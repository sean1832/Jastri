<!-- src-tauri/icons/source/mark-on-light.svg. Its edges fall on whole pixels at 16, 32, and 48px -->
<script lang="ts">
    import type { SVGAttributes } from "svelte/elements";

    let props: SVGAttributes<SVGSVGElement> = $props();
</script>

<svg viewBox="0 0 64 64" aria-hidden="true" {...props}>
    <path class="fill-logo" d="M16 4 H48 V16 H16 Z" />
    <path class="fill-accent-foreground" d="M36 20 H48 V44 A16 16 0 0 1 16 44 V40 H28 V44 A4 4 0 0 0 36 44 Z" />
</svg>
