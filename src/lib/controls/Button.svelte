<script lang="ts">
    import type { HTMLButtonAttributes } from "svelte/elements";
    import { twMerge } from "tailwind-merge";

    interface Props extends HTMLButtonAttributes {
        /** Ghost has no background until hovered. Destructive is for an action that loses data. */
        variant?: "primary" | "secondary" | "ghost" | "destructive";
        class?: string;
    }

    const LOOKS = {
        primary: "border-primary bg-primary focus-visible:outline-offset-2 text-primary-foreground",
        secondary: "border-secondary-border bg-secondary text-secondary-foreground",
        ghost: "hover:text-accent-foreground",
        destructive: "border-destructive bg-destructive focus-visible:outline-offset-2 text-destructive-foreground",
    };

    let { variant = "secondary", class: className, children, ...attributes }: Props = $props();
</script>

<button
    type="button"
    class={twMerge(
        "inline-flex h-6.5 cursor-pointer items-center justify-center gap-1.25 rounded-sm px-2.5",
        "border border-transparent text-xs whitespace-nowrap",
        "disabled:pointer-events-none disabled:opacity-40",
        "hover:bg-[linear-gradient(var(--color-accent),var(--color-accent))]", // tint over any background color
        "[&_svg]:size-4 [&_svg]:shrink-0", // icons
        LOOKS[variant],
        className,
    )}
    {...attributes}
>
    {@render children?.()}
</button>
