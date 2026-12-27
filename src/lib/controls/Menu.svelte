<script lang="ts" module>
    import type { Component } from "svelte";

    /** One action in a menu. */
    export interface MenuItem {
        readonly label: string;
        readonly icon: Component;
        /** Short note on the right. */
        readonly hint?: string;
        /** Runs once the menu is closed, so it can move the focus. */
        readonly onSelect: () => void;
    }
</script>

<script lang="ts">
    import { DropdownMenu } from "bits-ui";
    import type { Snippet } from "svelte";

    interface Props {
        /** Items with a line between the groups. */
        groups: readonly (readonly MenuItem[])[];
        /** Content of the button that opens the menu. */
        children: Snippet;
        /** Id of the button. */
        id?: string;
        /** Classes of the button. */
        class?: string;
    }

    let { groups, children, id, class: className }: Props = $props();

    let picked: MenuItem | null = null;

    function runPicked(event: Event): void {
        if (picked === null) {
            return; // closed without a choice, the focus goes back to the button
        }
        event.preventDefault();
        const { onSelect } = picked;
        picked = null;
        onSelect();
    }
</script>

<DropdownMenu.Root>
    <DropdownMenu.Trigger {id} class={className}>{@render children()}</DropdownMenu.Trigger>
    <DropdownMenu.Portal>
        <DropdownMenu.Content
            align="start"
            sideOffset={4}
            collisionPadding={8}
            preventScroll={false}
            onCloseAutoFocus={runPicked}
            class="bg-popover text-popover-foreground z-30 max-h-[min(480px,var(--bits-dropdown-menu-content-available-height))] w-65 overflow-auto rounded-lg border p-1 shadow-lg"
        >
            {#each groups as items, index (index)}
                {#if index > 0}
                    <DropdownMenu.Separator class="bg-border my-1 h-px" />
                {/if}
                {#each items as item (item.label)}
                    <DropdownMenu.Item
                        class="data-highlighted:bg-accent data-highlighted:text-accent-foreground flex min-h-7 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none"
                        onSelect={() => (picked = item)}
                    >
                        <item.icon class="text-muted-foreground size-4 shrink-0" />
                        <span class="min-w-0 flex-1 truncate">{item.label}</span>
                        {#if item.hint}
                            <span class="text-muted-foreground text-xs">{item.hint}</span>
                        {/if}
                    </DropdownMenu.Item>
                {/each}
            {/each}
        </DropdownMenu.Content>
    </DropdownMenu.Portal>
</DropdownMenu.Root>
