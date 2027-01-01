<script lang="ts" module>
    /** One choice in a drop-down list. */
    export interface SelectItem {
        readonly value: string;
        readonly label: string;
        /** What the choice means, for a tooltip. Undefined for a label that says it all. */
        readonly description?: string;
        /** Whether picking it causes a problem. Its label is red. */
        readonly hasProblem?: boolean;
    }
</script>

<script lang="ts">
    import CheckIcon from "@lucide/svelte/icons/check";
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import { Select } from "bits-ui";
    import { twMerge } from "tailwind-merge";

    interface Props {
        /** Id of the button. */
        id?: string;
        /** Name of the setting, for screen readers. */
        label: string;
        /** Text on the button, such as a short form of the picked label. */
        text: string;
        value: string;
        /** Choices, with a line between the groups. */
        groups: readonly (readonly SelectItem[])[];
        class?: string;
        onSelect: (value: string) => void;
    }

    let { id, label, text, value, groups, class: className, onSelect }: Props = $props();

    const items = $derived(groups.flat());
    const picked = $derived(items.find((item) => item.value === value));
</script>

<Select.Root type="single" {value} {items} scrollAlignment="center" onValueChange={onSelect}>
    <Select.Trigger
        {id}
        aria-label={`${label}, ${text}`}
        data-tooltip={picked?.description ?? label}
        class={twMerge(
            "hover:bg-accent data-[state=open]:bg-accent flex h-6.5 cursor-pointer items-center gap-1 rounded-sm px-1.5",
            className,
        )}
    >
        {text}
        <ChevronDownIcon class="text-muted-foreground size-3.5 shrink-0" />
    </Select.Trigger>
    <!-- no portal, a list inside a pop-up then counts as part of it -->
    <Select.Content
        sideOffset={4}
        collisionPadding={8}
        class="bg-popover text-popover-foreground z-40 max-h-[min(360px,var(--bits-select-content-available-height))] min-w-(--bits-select-anchor-width) rounded-lg border p-1 font-normal shadow-lg"
    >
        <Select.Viewport>
            {#each groups as group, index (index)}
                {#if index > 0}
                    <div role="separator" class="bg-border my-1 h-px"></div>
                {/if}
                {#each group as item (item.value)}
                    <!-- hovering would move the highlight, and the list scrolls to the highlight -->
                    <Select.Item
                        value={item.value}
                        label={item.label}
                        aria-label={item.description && `${item.label}. ${item.description}`}
                        data-tooltip={item.description}
                        data-tooltip-side="left"
                        onpointermove={(event) => event.preventDefault()}
                        class={twMerge(
                            "hover:bg-accent hover:text-accent-foreground data-highlighted:bg-accent data-highlighted:text-accent-foreground flex min-h-7 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none",
                            item.hasProblem &&
                                "text-destructive hover:text-destructive data-highlighted:text-destructive",
                        )}
                    >
                        {#snippet children({ selected })}
                            <span class="flex-1">{item.label}</span>
                            <CheckIcon class={["text-muted-foreground size-4 shrink-0", !selected && "invisible"]} />
                        {/snippet}
                    </Select.Item>
                {/each}
            {/each}
        </Select.Viewport>
    </Select.Content>
</Select.Root>
