<script lang="ts">
    import PlusIcon from "@lucide/svelte/icons/plus";
    import type { FieldSettings } from "../document/shape";
    import FieldMarks from "./FieldMarks.svelte";
    import RequiredMark from "./RequiredMark.svelte";

    interface Props {
        /** Id of the value that the field would get. */
        valueId: number;
        /** Name of the field that the item lacks. */
        name: string;
        /** Settings of the field, shown as marks. */
        field: FieldSettings;
        /** Whether the field must not be missing. */
        isRequired?: boolean;
        /** Id of the object that lacks it. */
        objectId: number;
        /** Add the field. */
        onAdd: () => void;
    }

    let { valueId, name, field, isRequired = false, objectId, onAdd }: Props = $props();
</script>

<!-- lines up with the heading of an object or list -->
<div class="relative -mx-3.5 h-9 border-t whitespace-nowrap">
    <!-- covers the row, the question mark lies on top -->
    <button
        type="button"
        id={`value-${valueId}`}
        class="hover:bg-accent focus:bg-muted absolute inset-0 cursor-pointer"
        data-tooltip={`Add ${name}`}
        aria-label={isRequired ? `Add ${name}, required` : `Add ${name}`}
        data-stop
        data-container={objectId}
        onclick={onAdd}
    ></button>
    <div class="text-muted-foreground pointer-events-none relative flex h-full items-center gap-1.5 pr-3.5 pl-1.5">
        <PlusIcon class="size-4 shrink-0" />
        <span class="flex min-w-0 font-semibold">
            <span class="truncate">{name}</span>
            {#if field.isRequired}
                <RequiredMark />
            {/if}
        </span>
        {#if isRequired}
            <span class="text-destructive">Required, not set</span>
        {:else}
            <span>Not set</span>
        {/if}
        <!-- over those of the other rows, which have two buttons after them -->
        <div class="mr-13 ml-auto"><FieldMarks label={name} {field} /></div>
    </div>
</div>
