<script lang="ts">
    import type { HTMLInputAttributes } from "svelte/elements";
    import { twMerge } from "tailwind-merge";

    interface Props extends HTMLInputAttributes {
        class?: string;
    }

    let { class: className, ...attributes }: Props = $props();
</script>

<input
    class={twMerge(
        "bg-box border-input h-7 w-full rounded-sm border px-1.75",
        "placeholder:text-muted-foreground aria-invalid:border-destructive",
        className,
    )}
    {...attributes}
/>
