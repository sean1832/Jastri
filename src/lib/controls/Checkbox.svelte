<script lang="ts">
    import CheckIcon from "@lucide/svelte/icons/check";
    import MinusIcon from "@lucide/svelte/icons/minus";
    import type { HTMLInputAttributes } from "svelte/elements";

    type Props = Omit<HTMLInputAttributes, "type" | "class">;

    let attributes: Props = $props();
</script>

<!-- the icons lie over the box, clicks go through them -->
<span class="grid size-4.5 place-items-center *:col-start-1 *:row-start-1">
    <input
        type="checkbox"
        class="peer border-checkbox-border bg-checkbox aria-invalid:border-destructive size-4.5 cursor-pointer appearance-none rounded-[3px] border"
        {...attributes}
    />
    <CheckIcon class="pointer-events-none size-3.5 opacity-0 peer-checked:opacity-100" />
    <MinusIcon class="text-muted-foreground pointer-events-none size-3.5 opacity-0 peer-indeterminate:opacity-100" />
</span>
