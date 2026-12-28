<script lang="ts" module>
    /** One menu of the bar. */
    export interface BarMenu {
        readonly label: string;
        readonly groups: MenuGroups;
    }
</script>

<script lang="ts">
    import { Menubar } from "bits-ui";
    import MenuEntries, { MENU_LIST_CLASS } from "./MenuEntries.svelte";
    import type { MenuGroups } from "./MenuEntries.svelte";

    interface Props {
        /** Menus, left to right. */
        menus: readonly BarMenu[];
    }

    let { menus }: Props = $props();

    let openLabel = $state(""); // empty while no menu is open
    let focusedBefore: Element | null = null;
    let picked: (() => void) | null = null;

    function changeOpen(label: string): void {
        if (openLabel === "" && label !== "") {
            focusedBefore = document.activeElement;
        }
        openLabel = label;
    }

    function finish(event: Event): void {
        event.preventDefault();
        if (openLabel !== "") {
            return; // moved on to the menu beside it
        }
        if (focusedBefore instanceof HTMLElement) {
            focusedBefore.focus({ preventScroll: true });
        }
        const runAction = picked;
        picked = null;
        runAction?.();
    }
</script>

<Menubar.Root class="flex items-center" bind:value={() => openLabel, changeOpen}>
    {#each menus as menu (menu.label)}
        <Menubar.Menu value={menu.label}>
            <Menubar.Trigger
                class="hover:bg-accent data-[state=open]:bg-accent data-[state=open]:text-accent-foreground h-6 cursor-pointer rounded-sm px-2"
            >
                {menu.label}
            </Menubar.Trigger>
            <Menubar.Portal>
                <Menubar.Content
                    align="start"
                    sideOffset={3}
                    collisionPadding={8}
                    onCloseAutoFocus={finish}
                    class={[MENU_LIST_CLASS, "w-65"]}
                >
                    <MenuEntries
                        groups={menu.groups}
                        onPick={(action) => (picked = action)}
                        onClose={() => changeOpen("")}
                    />
                </Menubar.Content>
            </Menubar.Portal>
        </Menubar.Menu>
    {/each}
</Menubar.Root>
