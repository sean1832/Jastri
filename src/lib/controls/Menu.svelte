<script lang="ts">
    import { DropdownMenu } from "bits-ui";
    import MenuEntries, { MENU_LIST_CLASS } from "./MenuEntries.svelte";
    import type { MenuGroups } from "./MenuEntries.svelte";
    import type { MenuPoint } from "./menu-point";

    interface Props {
        /** Button the menu hangs from, or the place of a right-click. The menu is open while there is one. */
        anchor: HTMLElement | MenuPoint | null;
        groups: MenuGroups;
        /** Whether the menu is as wide as its button, as for the list of a box. */
        hasAnchorWidth?: boolean;
        onClose: () => void;
    }

    let { anchor, groups, hasAnchorWidth = false, onClose }: Props = $props();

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

    // a press on the button closes the menu through its own click
    function keepForAnchor(event: PointerEvent): void {
        if (event.target instanceof Node && anchor instanceof Node && anchor.contains(event.target)) {
            event.preventDefault();
        }
    }
</script>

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
            class={[
                MENU_LIST_CLASS,
                hasAnchorWidth ? "w-(--bits-dropdown-menu-anchor-width) min-w-40" : "w-max max-w-80 min-w-70",
            ]}
        >
            <MenuEntries {groups} {onClose} onPick={(action) => (picked = action)} />
        </DropdownMenu.Content>
    </DropdownMenu.Portal>
</DropdownMenu.Root>
