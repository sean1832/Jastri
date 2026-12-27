<script lang="ts">
    import Button from "../controls/Button.svelte";
    import type { RecentFile } from "../disk/recent-files";
    import { formatOpenedTime } from "./opened-time";
    import { splitPath } from "./path-parts";
    import PlusIcon from "@lucide/svelte/icons/plus";
    import XIcon from "@lucide/svelte/icons/x";

    interface Props {
        recentFiles: readonly RecentFile[];
        /** Files are being dragged over the window. */
        isFileOver: boolean;
        onNew: () => void;
        onChoose: () => void;
        onOpen: (path: string) => void;
        /** Take a file off the recent list. The file itself stays. */
        onForget: (path: string) => void;
    }

    let { recentFiles, isFileOver, onNew, onChoose, onOpen, onForget }: Props = $props();

    const rows = $derived(recentFiles.map((file) => ({ ...file, ...splitPath(file.path) })));
</script>

<main class="mx-auto flex min-h-full w-full max-w-[624px] flex-col justify-center gap-6.5 p-8">
    <!-- Open JSON file area -->
    <button
        type="button"
        class={[
            "grid cursor-pointer justify-items-center gap-1 rounded-lg border border-dashed px-6 py-10",
            "hover:border-ring hover:bg-accent",
            isFileOver ? "border-ring bg-accent" : "border-checkbox-border bg-sidebar",
        ]}
        onclick={onChoose}
    >
        <span class="text-link text-[15px] font-semibold">Open a JSON file</span>
        <span class="text-muted-foreground">Click to choose one, or drop it here</span>
    </button>

    <section>
        <div class="mb-2 flex items-center justify-between">
            <h2 class="text-[18px]">Recent files</h2>
            <!--New File Button-->
            <Button onclick={onNew}><PlusIcon />New file</Button>
        </div>
        <!-- items -->
        <ol>
            {#each rows as row (row.path)}
                <li class="group hover:bg-accent -mx-2 flex items-center rounded-sm">
                    <button
                        type="button"
                        class="flex min-w-0 flex-1 cursor-pointer items-baseline gap-3 rounded-sm px-2 py-1.25 text-left"
                        title={row.path}
                        onclick={() => onOpen(row.path)}
                    >
                        <span class="text-link shrink-0">{row.name}</span>
                        <span class="text-muted-foreground flex-1 truncate">{row.folder}</span>
                        <time class="text-muted-foreground shrink-0" datetime={row.openedAt}>
                            {formatOpenedTime(new Date(row.openedAt), new Date())}
                        </time>
                    </button>
                    <Button
                        variant="ghost"
                        class="hover:bg-accent-foreground hover:text-destructive-foreground size-6.5 p-0 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 pointer-coarse:opacity-100"
                        title="Remove from recent files"
                        aria-label={`Remove ${row.name} from recent files`}
                        onclick={() => onForget(row.path)}
                    >
                        <XIcon />
                    </Button>
                </li>
            {:else}
                <li class="text-muted-foreground">Files you open are listed here.</li>
            {/each}
        </ol>
    </section>
</main>
