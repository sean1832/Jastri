<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import Button from "../controls/Button.svelte";
    import Menu from "../controls/Menu.svelte";
    import type { NullValue } from "../document/value";
    import type { FieldType } from "./field-types";
    import { buildTypeItems } from "./type-items";

    interface Props {
        id: string;
        value: NullValue;
        /** Receives the picked type. */
        onConvert: (type: FieldType) => void;
    }

    let { id, value, onConvert }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);
    let wasOpened = $state(false); // a menu for every null slows down a long list

    function toggle(button: HTMLElement): void {
        wasOpened = true;
        anchor = anchor === null ? button : null;
    }
</script>

<Button
    {id}
    class="bg-box border-input text-muted-foreground h-7 justify-self-start px-1.75 font-mono"
    title="Choose a type"
    aria-haspopup="menu"
    aria-expanded={anchor !== null}
    onclick={(event) => toggle(event.currentTarget)}
>
    null
    <ChevronDownIcon />
</Button>
{#if wasOpened}
    <Menu {anchor} groups={[buildTypeItems(value, onConvert)]} onClose={() => (anchor = null)} />
{/if}
