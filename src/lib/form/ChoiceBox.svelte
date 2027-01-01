<script lang="ts">
    import ChevronDownIcon from "@lucide/svelte/icons/chevron-down";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem } from "../controls/MenuEntries.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. It may be none of the options. */
        text: string;
        /** Text in an empty box that has options. */
        placeholder?: string;
        /** Undefined for none. */
        options: readonly string[] | undefined;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        onInput: (text: string) => void;
        /** Open the settings, where the options are. Undefined where they cannot be opened. */
        onOpenSettings?: () => void;
    }

    let { id, label, text, placeholder = "Empty", options, problem, onInput, onOpenSettings }: Props = $props();

    let anchor = $state.raw<HTMLElement | null>(null);

    const emptyText = $derived.by(() => {
        if (options !== undefined) {
            return placeholder;
        }
        return onOpenSettings === undefined ? "No options" : "Add options";
    });

    const groups = $derived.by((): MenuItem[][] => {
        const optionItems = (options ?? []).map((option) => ({
            label: option,
            isChecked: option === text,
            onSelect: () => pick(option),
        }));
        const clearItem: MenuItem = { label: "Clear", isDisabled: text === "", onSelect: () => pick("") };
        if (onOpenSettings === undefined) {
            return [optionItems, [clearItem]];
        }
        const editItem: MenuItem = { label: "Edit options...", onSelect: onOpenSettings };
        return [optionItems, [clearItem, editItem]];
    });

    function pick(option: string): void {
        document.getElementById(id)?.focus(); // starts a visit, so the pick is its own undo step
        if (option !== text) {
            onInput(option);
        }
    }

    function press(button: HTMLElement): void {
        if (options === undefined) {
            onOpenSettings?.();
            return;
        }
        anchor = anchor === null ? button : null;
    }
</script>

<ValidationMessage id={`${id}-message`} text={problem}>
    <button
        type="button"
        {id}
        class={[
            "bg-box flex h-7 w-full cursor-pointer items-center gap-1 rounded-sm border pr-1.5 pl-1.75 text-left",
            problem === null ? "border-input" : "border-destructive",
        ]}
        aria-label={`${label}, ${text === "" ? emptyText : text}`}
        aria-haspopup="menu"
        aria-expanded={anchor !== null}
        aria-describedby={problem === null ? undefined : `${id}-message`}
        onclick={(event) => press(event.currentTarget)}
    >
        <span class={["min-w-0 flex-1 truncate", text === "" && "text-muted-foreground"]}>
            {text === "" ? emptyText : text}
        </span>
        <ChevronDownIcon class="text-muted-foreground size-3.5 shrink-0" />
    </button>
</ValidationMessage>
<Menu {anchor} {groups} hasAnchorWidth onClose={() => (anchor = null)} />
