<script lang="ts">
    import CollapseAllIcon from "@lucide/svelte/icons/list-chevrons-down-up";
    import ExpandAllIcon from "@lucide/svelte/icons/list-chevrons-up-down";
    import Button from "../controls/Button.svelte";

    interface Props {
        /** Panel that the buttons are in, for screen readers. */
        panel: "form" | "JSON";
        /** Close every object and list in the panel. */
        onCollapseAll: () => void;
        /** Open every object and list in the panel. */
        onExpandAll: () => void;
    }

    let { panel, onCollapseAll, onExpandAll }: Props = $props();
</script>

<!-- a press leaves the focus where it is -->
{#snippet button(label: string, Icon: typeof CollapseAllIcon, onclick: () => void)}
    <Button
        variant="ghost"
        class="text-muted-foreground size-7 p-0"
        data-tooltip={label}
        aria-label={`${label} in the ${panel}`}
        onmousedown={(event) => event.preventDefault()}
        {onclick}
    >
        <Icon />
    </Button>
{/snippet}

<div class="flex shrink-0 gap-0.5">
    {@render button("Collapse all", CollapseAllIcon, onCollapseAll)}
    {@render button("Expand all", ExpandAllIcon, onExpandAll)}
</div>
