<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import FileIcon from "@lucide/svelte/icons/file-braces";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/MenuEntries.svelte";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        /** Files whose tabs are out of sight at the left end of the bar. */
        filesBefore: readonly OpenFile[];
        /** Files whose tabs are out of sight at the right end of the bar. */
        filesAfter: readonly OpenFile[];
        /** Folder that tells a file from another one with the same name. Empty when the name is enough. */
        findHint: (file: OpenFile) => string;
        onShow: (file: OpenFile) => void;
        onClose: (file: OpenFile) => void;
    }

    let { filesBefore, filesAfter, findHint, onShow, onClose }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    const groups = $derived([filesBefore, filesAfter].filter((files) => files.length > 0).map(buildItems));

    function buildItems(files: readonly OpenFile[]): readonly MenuItem[] {
        return files.map((file) => ({
            label: file.name,
            icon: FileIcon,
            hint: findHint(file),
            tooltip: file.place?.path,
            isUnsaved: file.isUnsaved,
            onSelect: () => onShow(file),
            onRemove: () => onClose(file),
        }));
    }

    function toggle({ currentTarget }: MouseEvent & { currentTarget: HTMLElement }): void {
        anchor = anchor === null ? currentTarget : null;
    }
</script>

<!-- a press leaves the focus in the form -->
<button
    type="button"
    class={[
        "hover:bg-accent ml-0.5 grid size-7 shrink-0 cursor-pointer place-items-center self-center rounded-sm",
        anchor === null ? "text-muted-foreground" : "bg-accent text-accent-foreground",
    ]}
    data-tooltip="Hidden tabs"
    aria-label="Hidden tabs"
    aria-haspopup="menu"
    aria-expanded={anchor !== null}
    onmousedown={(event) => event.preventDefault()}
    onclick={toggle}
>
    <ChevronDownIcon class="size-4" />
</button>
<Menu {anchor} {groups} onClose={() => (anchor = null)} />
