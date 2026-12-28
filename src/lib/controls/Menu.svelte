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
        /** Short note on the right. */
        readonly hint?: string;
        /** Short note on the right in red, such as a loss of data. */
        readonly warning?: string;
        /** Entries with a line between the groups. */
        readonly groups: readonly (readonly (MenuItem | Submenu)[])[];
        /** Makes the entry an action too, for a click, Enter, or Space. The right arrow and hovering open the items. */
        readonly onSelect?: () => void;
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

    let picked: (() => void) | null = null;

    function runPicked(event: Event): void {
        if (picked === null) {
            return; // closed without a choice, the focus goes back to where it was
        }
        event.preventDefault();
        const runAction = picked;
        picked = null;
        runAction();
    }

    // the menu turns the right arrow into a click without detail, which opens the items
    function clickSubmenu(event: MouseEvent, { onSelect }: Submenu): void {
        if (onSelect === undefined || event.detail === 0) {
            return;
        }
        event.preventDefault(); // the items stay closed
        picked = onSelect;
        onClose();
    }

    function pressSubmenu(event: KeyboardEvent, { onSelect }: Submenu): void {
        if (onSelect === undefined || (event.key !== "Enter" && event.key !== " ")) {
            return;
        }
        event.preventDefault(); // the items stay closed
        picked = onSelect;
        onClose();
    }

    // a press on the button closes the menu through its own click
    function keepForAnchor(event: PointerEvent): void {
        if (event.target instanceof Node && anchor?.contains(event.target)) {
            event.preventDefault();
        }
    }
</script>

{#snippet labelAndNotes(entry: MenuItem | Submenu)}
    <span class="min-w-0 flex-1 truncate">{entry.label}</span>
    {#if entry.hint}
        <span class="text-muted-foreground text-xs">{entry.hint}</span>
    {/if}
    {#if entry.warning}
        <span class="text-destructive text-xs">{entry.warning}</span>
    {/if}
{/snippet}

{#snippet itemEntry(item: MenuItem)}
    <DropdownMenu.Item
        class={[ENTRY_CLASS, item.isDestructive && "text-destructive data-highlighted:text-destructive"]}
        disabled={item.isDisabled}
        onSelect={() => (picked = item.onSelect)}
    >
        <item.icon class={["size-4 shrink-0", !item.isDestructive && "text-muted-foreground"]} />
        {@render labelAndNotes(item)}
    </DropdownMenu.Item>
{/snippet}

{#snippet submenuEntry(submenu: Submenu)}
    <DropdownMenu.Sub>
        <DropdownMenu.SubTrigger
            class={ENTRY_CLASS}
            onclick={(event) => clickSubmenu(event, submenu)}
            onkeydown={(event) => pressSubmenu(event, submenu)}
        >
            <submenu.icon class="text-muted-foreground size-4 shrink-0" />
            {@render labelAndNotes(submenu)}
            <ChevronRightIcon class="text-muted-foreground size-4 shrink-0" />
        </DropdownMenu.SubTrigger>
        <DropdownMenu.Portal>
            <DropdownMenu.SubContent collisionPadding={8} class={[LIST_CLASS, "w-60"]}>
                {@render entryGroups(submenu.groups)}
            </DropdownMenu.SubContent>
        </DropdownMenu.Portal>
    </DropdownMenu.Sub>
{/snippet}

{#snippet entryGroups(shownGroups: Props["groups"])}
    {#each shownGroups as entries, index (index)}
        {#if index > 0}
            <DropdownMenu.Separator class="bg-border my-1 h-px" />
        {/if}
        {#each entries as entry (entry.label)}
            {#if "groups" in entry}
                {@render submenuEntry(entry)}
            {:else}
                {@render itemEntry(entry)}
            {/if}
        {/each}
    {/each}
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
            {@render entryGroups(groups)}
        </DropdownMenu.Content>
    </DropdownMenu.Portal>
</DropdownMenu.Root>
