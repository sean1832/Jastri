<script lang="ts">
    import IndentationIcon from "@lucide/svelte/icons/list-indent-increase";
    import Button from "../controls/Button.svelte";
    import Menu from "../controls/Menu.svelte";
    import { applyIndentation } from "../document/spacing";
    import CollapseButtons from "../form/CollapseButtons.svelte";
    import { buildIndentationMenu } from "./indentation-menu";
    import type { OpenFile } from "./open-file.svelte";

    interface Props {
        file: OpenFile;
        /** Put the file on one line. Not yet confirmed when it has comments. */
        onMinify: (file: OpenFile) => void;
        onCollapseAll: () => void;
        onExpandAll: () => void;
    }

    let { file, onMinify, onCollapseAll, onExpandAll }: Props = $props();

    let menuAnchor = $state.raw<HTMLElement | null>(null);
    let focusedBefore: HTMLElement | null = null; // when the menu opened

    const menuGroups = $derived.by(() => {
        if (menuAnchor === null) {
            return []; // looking for comments takes a while in a large file
        }
        return buildIndentationMenu({
            file: file.document,
            onIndent: (indentation) => {
                focusedBefore?.focus({ preventScroll: true });
                file.edit(applyIndentation(file.document, indentation));
            },
            onMinify: () => {
                focusedBefore?.focus({ preventScroll: true });
                onMinify(file);
            },
        });
    });

    function toggleMenu(event: MouseEvent & { currentTarget: HTMLElement }): void {
        if (menuAnchor !== null) {
            menuAnchor = null;
            return;
        }
        file.takeTyping(); // the menu tells about the text as it is now
        focusedBefore = findFocused();
        menuAnchor = event.currentTarget;
    }

    // the text editor is in a shadow root, which hides its focus from the page
    function findFocused(): HTMLElement | null {
        const focused = document.activeElement?.shadowRoot?.activeElement ?? document.activeElement;
        return focused instanceof HTMLElement ? focused : null;
    }
</script>

<div class="flex h-8 shrink-0 items-center gap-0.5 border-b pr-1.5 pl-3">
    <h2 class="text-muted-foreground min-w-0 flex-1 truncate text-xs">JSON</h2>
    <!-- a press leaves the focus in the text. An edit would replace a draft -->
    <Button
        variant="ghost"
        class="text-muted-foreground aria-expanded:bg-accent aria-expanded:text-accent-foreground size-7 shrink-0 p-0"
        data-tooltip="JSON indentation"
        aria-label="JSON indentation"
        aria-haspopup="menu"
        aria-expanded={menuAnchor !== null}
        disabled={file.draft !== null}
        onmousedown={(event) => event.preventDefault()}
        onclick={toggleMenu}
    >
        <IndentationIcon />
    </Button>
    <CollapseButtons panel="JSON" {onCollapseAll} {onExpandAll} />
</div>
<Menu anchor={menuAnchor} groups={menuGroups} onClose={() => (menuAnchor = null)} />
