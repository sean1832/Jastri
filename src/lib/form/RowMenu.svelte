<script lang="ts">
    import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
    import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import PencilIcon from "@lucide/svelte/icons/pencil";
    import ShapesIcon from "@lucide/svelte/icons/shapes";
    import Trash2Icon from "@lucide/svelte/icons/trash-2";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem, Submenu } from "../controls/Menu.svelte";
    import type { JsonValue } from "../document/value";
    import { FIELD_TYPES, convertValue } from "./field-types";

    interface Props {
        /** Button the menu hangs from. The menu is open while there is one. */
        anchor: HTMLElement | null;
        /** Value of the row. */
        value: JsonValue;
        isItem: boolean;
        isFirst: boolean;
        isLast: boolean;
        onClose: () => void;
        onRename: () => void;
        /** Receives the value in its new type. */
        onConvert: (newValue: JsonValue) => void;
        onDuplicate: () => void;
        /** Receives -1 for up, 1 for down. */
        onMove: (step: -1 | 1) => void;
        onRemove: () => void;
    }

    let props: Props = $props();

    const groups = $derived.by((): (MenuItem | Submenu)[][] => {
        const rename: MenuItem = { label: "Rename", icon: PencilIcon, hint: "F2", onSelect: props.onRename };
        const changeType: Submenu = { label: "Change type", icon: ShapesIcon, items: buildTypeItems(props.value) };
        return [
            props.isItem ? [changeType] : [rename, changeType],
            [
                { label: "Duplicate", icon: CopyIcon, onSelect: props.onDuplicate },
                {
                    label: "Move up",
                    icon: ArrowUpIcon,
                    hint: "Alt+Up",
                    isDisabled: props.isFirst,
                    onSelect: () => props.onMove(-1),
                },
                {
                    label: "Move down",
                    icon: ArrowDownIcon,
                    hint: "Alt+Down",
                    isDisabled: props.isLast,
                    onSelect: () => props.onMove(1),
                },
            ],
            [{ label: "Remove", icon: Trash2Icon, isDestructive: true, onSelect: props.onRemove }],
        ];
    });

    function buildTypeItems(value: JsonValue): MenuItem[] {
        const looks = FIELD_TYPES.filter(({ type }) => type !== value.kind);
        return looks.map(({ type, label, icon }) => {
            const newValue = convertValue(value, type);
            if (newValue === null) {
                return { label, icon, hint: "Would lose data", isDisabled: true, onSelect: () => {} };
            }
            return { label, icon, onSelect: () => props.onConvert(newValue) };
        });
    }
</script>

<Menu anchor={props.anchor} {groups} onClose={props.onClose} />
