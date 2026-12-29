<script lang="ts">
    import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
    import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
    import PencilIcon from "@lucide/svelte/icons/pencil";
    import ShapesIcon from "@lucide/svelte/icons/shapes";
    import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
    import Trash2Icon from "@lucide/svelte/icons/trash-2";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem, Submenu } from "../controls/MenuEntries.svelte";
    import type { Shape } from "../document/shape";
    import type { JsonValue } from "../document/value";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";
    import { buildTypeItems } from "./type-items";

    interface Props {
        /** Button the menu hangs from. The menu is open while there is one. */
        anchor: HTMLElement | null;
        /** Value of the row. */
        value: JsonValue;
        type: FieldType;
        /** Settings of the value. Undefined inside a list. */
        shape: Shape | undefined;
        isItem: boolean;
        /** Whether a list that holds the row can have settings. Lists inside a list cannot. */
        canListFollow: boolean;
        /** Whether the list that holds the row follows a template. */
        isListFollowing: boolean;
        isFirst: boolean;
        isLast: boolean;
        onClose: () => void;
        onRename: () => void;
        /** Receives the picked type. */
        onConvert: (type: FieldType) => void;
        onOpenSettings: () => void;
        onMakeTemplate: () => void;
        onDuplicate: () => void;
        /** Receives -1 for up, 1 for down. */
        onMove: (step: -1 | 1) => void;
        onRemove: () => void;
    }

    let props: Props = $props();

    const groups = $derived.by((): (MenuItem | Submenu)[][] => {
        const rename: MenuItem = { label: "Rename", icon: PencilIcon, hint: "F2", onSelect: props.onRename };
        const changeType: Submenu = {
            label: "Change type",
            icon: ShapesIcon,
            groups: [buildTypeItems(props.value, props.shape, props.onConvert)],
        };
        const needsTemplate = props.shape === undefined;
        const settings: MenuItem = {
            label: "Settings",
            icon: SlidersHorizontalIcon,
            hint: needsTemplate ? "Needs a template" : undefined,
            isDisabled: needsTemplate,
            onSelect: props.onOpenSettings,
        };
        const makeTemplate: MenuItem = {
            label: "Make template...",
            icon: LayoutTemplateIcon,
            hint: props.canListFollow ? undefined : "Outer list needs one first",
            isDisabled: !props.canListFollow,
            onSelect: props.onMakeTemplate,
        };
        const isContainer = props.value.kind === "group" || props.value.kind === "list";
        const canMakeTemplate = props.isItem && isContainer && !props.isListFollowing;
        const hasSettings = getFieldTypeLook(props.type).settings !== undefined;
        return [
            [
                ...(props.isItem ? [] : [rename]),
                changeType,
                ...(hasSettings ? [settings] : []),
                ...(canMakeTemplate ? [makeTemplate] : []),
            ],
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
            [{ label: "Remove", icon: Trash2Icon, hint: "Del", isDestructive: true, onSelect: props.onRemove }],
        ];
    });
</script>

<Menu anchor={props.anchor} {groups} onClose={props.onClose} />
