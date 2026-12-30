<script lang="ts">
    import type { MenuPoint } from "../controls/menu-point";
    import Popover from "../controls/Popover.svelte";
    import type { Template } from "../document/template";
    import TemplateNameBox from "./TemplateNameBox.svelte";

    interface Props {
        /** Button or place that the form hangs from. */
        anchor: HTMLElement | MenuPoint;
        /** Templates of the file. A new one needs another name. */
        templates: readonly Template[];
        /** Receives the name of the new template. */
        onMake: (name: string) => void;
        /** Runs on Escape, before `onClose`. */
        onEscape: () => void;
        onClose: () => void;
    }

    let { anchor, templates, onMake, onEscape, onClose }: Props = $props();

    function make(name: string): void {
        onClose();
        onMake(name);
    }
</script>

<Popover label="Make template" {anchor} align="end" class="w-60" {onEscape} {onClose}>
    <TemplateNameBox {templates} onMake={make} />
</Popover>
