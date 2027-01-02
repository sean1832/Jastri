<script lang="ts">
    import CheckIcon from "@lucide/svelte/icons/check";
    import MinusIcon from "@lucide/svelte/icons/minus";
    import type { HTMLInputAttributes } from "svelte/elements";

    interface Props extends Omit<HTMLInputAttributes, "type" | "class" | "readonly" | "onclick"> {
        /** Whether the user cannot change it. It still takes the focus, unlike a disabled one. */
        isReadOnly?: boolean;
    }

    let { isReadOnly = false, ...attributes }: Props = $props();

    function click(event: MouseEvent): void {
        if (isReadOnly) {
            event.preventDefault(); // the browser then puts the old state back
        }
    }
</script>

<!-- the icons lie over the box, clicks go through them -->
<span class="grid size-4.5 place-items-center *:col-start-1 *:row-start-1">
    <input
        type="checkbox"
        class={[
            "peer border-checkbox-border aria-invalid:border-destructive size-4.5 appearance-none rounded-[3px] border",
            isReadOnly ? "cursor-default bg-transparent" : "bg-checkbox cursor-pointer",
        ]}
        aria-readonly={isReadOnly || undefined}
        {...attributes}
        onclick={click}
    />
    <CheckIcon class="pointer-events-none size-3.5 opacity-0 peer-checked:opacity-100" />
    <MinusIcon class="text-muted-foreground pointer-events-none size-3.5 opacity-0 peer-indeterminate:opacity-100" />
</span>
