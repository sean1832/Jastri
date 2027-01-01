<script lang="ts" module>
    import type { Component } from "svelte";

    /** One action in a menu. */
    export interface MenuItem {
        readonly label: string;
        /** Menus of the title bar have none. */
        readonly icon?: Component;
        /** Short note on the right, such as a shortcut. */
        readonly hint?: string;
        /** Short note on the right in red, such as a loss of data. */
        readonly warning?: string;
        readonly isDisabled?: boolean;
        /** Whether a check mark shows, for one of several choices. Undefined for a plain action. */
        readonly isChecked?: boolean;
        /** Whether the action loses data. */
        readonly isDestructive?: boolean;
        /** Shows after a while under the pointer, such as a path. */
        readonly tooltip?: string;
        /** Runs once the menu is closed, so it can move the focus. */
        readonly onSelect: () => void;
        /** Runs for the cross on the right, and for Delete. The menu stays open, unless the entry is unsaved. */
        readonly onRemove?: () => void;
        /** Whether a dot stands in for the cross, as in a tab. A question then follows the removal. */
        readonly isUnsaved?: boolean;
    }

    /** An entry that opens more items beside the menu. */
    export interface Submenu {
        readonly label: string;
        /** Menus of the title bar have none. */
        readonly icon?: Component;
        /** Short note on the right. */
        readonly hint?: string;
        /** Short note on the right in red, such as a loss of data. */
        readonly warning?: string;
        /** Whether a check mark shows, as the label is the current one of several choices. */
        readonly isChecked?: boolean;
        /** Entries with a line between the groups. */
        readonly groups: MenuGroups;
        /** Makes the label an action too, for a click, Enter, or Space. Its arrow, the right arrow key, and hovering open the items. */
        readonly onSelect?: () => void;
    }

    /** Entries with a line between the groups. */
    export type MenuGroups = readonly (readonly (MenuItem | Submenu)[])[];

    /** Look of the list that holds the entries. */
    export const MENU_LIST_CLASS =
        "bg-popover text-popover-foreground z-30 max-h-[min(480px,var(--bits-floating-available-height))] overflow-auto rounded-lg border p-1 shadow-menu outline-none";

    /** Look of one entry. `data-highlighted` marks the one that the pointer or the keys are on. */
    export const MENU_ENTRY_CLASS =
        "data-highlighted:bg-accent data-highlighted:text-accent-foreground data-[state=open]:bg-accent flex min-h-7 cursor-pointer items-center gap-2.5 rounded-md px-2.5 outline-none data-disabled:cursor-default data-disabled:opacity-50";
</script>

<script lang="ts">
    import CheckIcon from "@lucide/svelte/icons/check";
    import ChevronRightIcon from "@lucide/svelte/icons/chevron-right";
    import XIcon from "@lucide/svelte/icons/x";
    import { DropdownMenu } from "bits-ui";
    import { tick } from "svelte";

    interface Props {
        groups: MenuGroups;
        /** Receives the picked action. To be run once the menu is closed. */
        onPick: (action: () => void) => void;
        /** Close the menu. */
        onClose: () => void;
    }

    type SubmenuSide = "left" | "right";

    let { groups, onPick, onClose }: Props = $props();

    // items of a list on the left open further left, away from the lists before it
    function resolveSubmenuSide(listProps: Record<string, unknown>): SubmenuSide {
        if (listProps["data-side"] === "left") {
            return "left";
        }
        return "right";
    }

    // Bits UI only closes a menu for the left button, so two would be open after a right-click elsewhere
    function closeOnRightPress(event: PointerEvent): void {
        const isInMenu = event.target instanceof Element && event.target.closest("[role=menu]") !== null;
        if (event.button === 2 && !isInMenu) {
            onClose();
        }
    }

    // the menu turns the right arrow into a click without detail, which opens the items
    function clickSubmenu(event: MouseEvent, { onSelect }: Submenu): void {
        const isOnArrow = event.target instanceof Element && event.target.closest("[data-arrow]") !== null;
        if (onSelect === undefined || event.detail === 0 || isOnArrow) {
            return;
        }
        event.preventDefault(); // the items stay closed
        onPick(onSelect);
        onClose();
    }

    function pressSubmenu(event: KeyboardEvent, { onSelect }: Submenu): void {
        if (onSelect === undefined || (event.key !== "Enter" && event.key !== " ")) {
            return;
        }
        event.preventDefault(); // the items stay closed
        onPick(onSelect);
        onClose();
    }

    function clickItem(event: MouseEvent & { currentTarget: HTMLElement }, item: MenuItem): void {
        if (event.target instanceof Element && event.target.closest("[data-remove]") !== null) {
            void remove(event, item);
        }
    }

    function pressItem(event: KeyboardEvent & { currentTarget: HTMLElement }, item: MenuItem): void {
        if (event.key === "Delete") {
            void remove(event, item);
        }
    }

    async function remove(
        event: Event & { currentTarget: HTMLElement },
        { onRemove, isUnsaved }: MenuItem,
    ): Promise<void> {
        if (onRemove === undefined) {
            return;
        }
        event.preventDefault(); // does not pick the entry
        if (isUnsaved) {
            onPick(onRemove);
            onClose();
            return;
        }
        const menu = event.currentTarget.closest("[role=menu]");
        onRemove();
        await tick();
        // the next entry takes the place of the removed one, only the last leaves the focus nowhere
        if (menu !== null && !menu.contains(document.activeElement)) {
            [...menu.querySelectorAll<HTMLElement>("[role=menuitem]")].at(-1)?.focus();
        }
    }
</script>

<svelte:window onpointerdowncapture={closeOnRightPress} />

{#snippet labelAndNotes(entry: MenuItem | Submenu)}
    <!-- a long note is cut before the label -->
    <span class="min-w-0 grow truncate">{entry.label}</span>
    {#if entry.hint}
        <span class="text-muted-foreground min-w-0 shrink-1000 truncate text-xs">{entry.hint}</span>
    {/if}
    {#if entry.warning}
        <span class="text-destructive text-xs">{entry.warning}</span>
    {/if}
{/snippet}

{#snippet choiceEntry(item: MenuItem)}
    <DropdownMenu.CheckboxItem
        class={MENU_ENTRY_CLASS}
        checked={item.isChecked}
        disabled={item.isDisabled}
        onSelect={() => onPick(item.onSelect)}
    >
        {#if item.icon}
            <item.icon class="text-muted-foreground size-4 shrink-0" />
        {/if}
        {@render labelAndNotes(item)}
        <CheckIcon class={["text-muted-foreground size-4 shrink-0", !item.isChecked && "invisible"]} />
    </DropdownMenu.CheckboxItem>
{/snippet}

{#snippet itemEntry(item: MenuItem)}
    <DropdownMenu.Item
        class={[MENU_ENTRY_CLASS, item.isDestructive && "text-destructive data-highlighted:text-destructive"]}
        disabled={item.isDisabled}
        data-tooltip={item.tooltip}
        data-tooltip-side="left"
        aria-keyshortcuts={item.onRemove === undefined ? undefined : "Delete"}
        onclick={(event) => clickItem(event, item)}
        onkeydown={(event) => pressItem(event, item)}
        onSelect={() => onPick(item.onSelect)}
    >
        {#if item.icon}
            <item.icon class={["size-4 shrink-0", !item.isDestructive && "text-muted-foreground"]} />
        {/if}
        {@render labelAndNotes(item)}
        {#if item.isUnsaved}
            <span class="sr-only">, unsaved changes</span>
        {/if}
        {#if item.onRemove !== undefined}
            <!-- for the pointer. A menu entry can hold no button, the keyboard has Delete -->
            <span
                class="group/remove hover:bg-accent text-muted-foreground hover:text-accent-foreground -mr-1.5 grid size-5 shrink-0 place-items-center rounded-sm"
                aria-hidden="true"
                data-remove
            >
                {#if item.isUnsaved}
                    <span class="size-2 rounded-full bg-current group-hover/remove:hidden"></span>
                {/if}
                <XIcon class={["size-4", item.isUnsaved && "hidden group-hover/remove:block"]} />
            </span>
        {/if}
    </DropdownMenu.Item>
{/snippet}

{#snippet submenuEntry(submenu: Submenu, side: SubmenuSide)}
    <DropdownMenu.Sub>
        <DropdownMenu.SubTrigger
            class={MENU_ENTRY_CLASS}
            onclick={(event) => clickSubmenu(event, submenu)}
            onkeydown={(event) => pressSubmenu(event, submenu)}
        >
            {#if submenu.icon}
                <submenu.icon class="text-muted-foreground size-4 shrink-0" />
            {/if}
            {@render labelAndNotes(submenu)}
            {#if submenu.isChecked}
                <CheckIcon class="text-muted-foreground size-4 shrink-0" />
                <span class="sr-only">, current</span>
            {/if}
            <!-- a line sets the arrow apart from a label that is an action, as in a split button -->
            <span class="-mr-2.5 flex shrink-0 items-center gap-2 self-stretch pr-2.5" data-arrow>
                {#if submenu.onSelect !== undefined}
                    <span class="bg-muted-foreground/40 h-4 w-px"></span>
                {/if}
                <ChevronRightIcon class="text-muted-foreground size-4" />
            </span>
        </DropdownMenu.SubTrigger>
        <DropdownMenu.Portal>
            <DropdownMenu.SubContent
                {side}
                collisionPadding={8}
                class={[MENU_LIST_CLASS, "w-max max-w-[min(560px,var(--bits-floating-available-width))] min-w-60"]}
            >
                <!-- drawn here to read the side the list ended on, which is the other one when the first has no room -->
                {#snippet child({ props, wrapperProps })}
                    <div {...wrapperProps}>
                        <div {...props}>
                            {@render entryGroups(submenu.groups, resolveSubmenuSide(props))}
                        </div>
                    </div>
                {/snippet}
            </DropdownMenu.SubContent>
        </DropdownMenu.Portal>
    </DropdownMenu.Sub>
{/snippet}

{#snippet entryGroups(shownGroups: MenuGroups, submenuSide: SubmenuSide)}
    {#each shownGroups as entries, index (index)}
        {#if index > 0}
            <DropdownMenu.Separator class="bg-border my-1 h-px" />
        {/if}
        {#each entries as entry, entryIndex (entryIndex)}
            {#if "groups" in entry}
                {@render submenuEntry(entry, submenuSide)}
            {:else if entry.isChecked !== undefined}
                {@render choiceEntry(entry)}
            {:else}
                {@render itemEntry(entry)}
            {/if}
        {/each}
    {/each}
{/snippet}

{@render entryGroups(groups, "right")}
