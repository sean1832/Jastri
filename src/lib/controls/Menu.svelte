<script lang="ts" module>
    import type { Component } from "svelte";

    /** One action in a menu. */
    export interface MenuItem {
        readonly label: string;
        readonly icon: Component;
        /** Short note on the right, such as a shortcut. */
        readonly hint?: string;
        /** Short note on the right in red, such as a loss of data. */
        readonly warning?: string;
        readonly isDisabled?: boolean;
        /** Whether the action loses data. */
        readonly isDestructive?: boolean;
        /** Runs once the menu is closed, so it can move the focus. */
        readonly onSelect: () => void;
    }

    /** An entry that opens more items beside the menu. */
    export interface Submenu {
        readonly label: string;
        readonly icon: Component;
        readonly items: readonly MenuItem[];
    }
</script>

<script lang="ts">
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import { DropdownMenu } from "bits-ui";

    interface Props {
        /** Button the menu hangs from. The menu is open while there is one. */
        anchor: HTMLElement | null;
        /** Entries with a line between the groups. */
        groups: readonly (readonly (MenuItem | Submenu)[])[];
        onClose: () => void;
    }

    const LIST_CLASS =
        "bg-popover text-popover-foreground z-30 max-h-[min(480px,var(--bits-dropdown-menu-content-available-height))] overflow-auto rounded-lg border p-1 shadow-lg";
    const ENTRY_CLASS =
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[state=open]:bg-accent flex min-h-7 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none data-disabled:cursor-default data-disabled:opacity-50";

    let { anchor, groups, onClose }: Props = $props();

    let picked: MenuItem | null = null;

    function runPicked(event: Event): void {
        if (picked === null) {
            return; // closed without a choice, the focus goes back to where it was
        }
        event.preventDefault();
        const { onSelect } = picked;
        picked = null;
        onSelect();
    }

    // a press on the button closes the menu through its own click
    function keepForAnchor(event: PointerEvent): void {
        if (event.target instanceof Node && anchor?.contains(event.target)) {
            event.preventDefault();
        }
    }
</script>

{#snippet itemEntry(item: MenuItem)}
    <DropdownMenu.Item
        class={[ENTRY_CLASS, item.isDestructive && "text-destructive data-highlighted:text-destructive"]}
        disabled={item.isDisabled}
        onSelect={() => (picked = item)}
    >
        <item.icon class={["size-4 shrink-0", !item.isDestructive && "text-muted-foreground"]} />
        <span class="min-w-0 flex-1 truncate">{item.label}</span>
        {#if item.hint}
            <span class="text-muted-foreground text-xs">{item.hint}</span>
        {/if}
        {#if item.warning}
            <span class="text-destructive text-xs">{item.warning}</span>
        {/if}
    </DropdownMenu.Item>
{/snippet}

<DropdownMenu.Root bind:open={() => anchor !== null, (isOpen) => !isOpen && onClose()}>
    <DropdownMenu.Portal>
        <DropdownMenu.Content
            customAnchor={anchor}
            align="start"
            sideOffset={4}
            collisionPadding={8}
            preventScroll={false}
            onInteractOutside={keepForAnchor}
            onCloseAutoFocus={runPicked}
            class={[LIST_CLASS, "w-65"]}
        >
            {#each groups as entries, index (index)}
                {#if index > 0}
                    <DropdownMenu.Separator class="bg-border my-1 h-px" />
                {/if}
                {#each entries as entry (entry.label)}
                    {#if "items" in entry}
                        <DropdownMenu.Sub>
                            <DropdownMenu.SubTrigger class={ENTRY_CLASS}>
                                <entry.icon class="text-muted-foreground size-4 shrink-0" />
                                <span class="min-w-0 flex-1 truncate">{entry.label}</span>
                                <ChevronRightIcon class="text-muted-foreground size-4 shrink-0" />
                            </DropdownMenu.SubTrigger>
                            <DropdownMenu.Portal>
                                <DropdownMenu.SubContent collisionPadding={8} class={[LIST_CLASS, "w-60"]}>
                                    {#each entry.items as item (item.label)}
                                        {@render itemEntry(item)}
                                    {/each}
                                </DropdownMenu.SubContent>
                            </DropdownMenu.Portal>
                        </DropdownMenu.Sub>
                    {:else}
                        {@render itemEntry(entry)}
                    {/if}
                {/each}
            {/each}
        </DropdownMenu.Content>
    </DropdownMenu.Portal>
</DropdownMenu.Root>
