<script lang="ts">
    import ArrowDownIcon from "@lucide/svelte/icons/arrow-down";
    import ArrowDownFromLineIcon from "@lucide/svelte/icons/arrow-down-from-line";
    import ArrowDownToLineIcon from "@lucide/svelte/icons/arrow-down-to-line";
    import ArrowUpIcon from "@lucide/svelte/icons/arrow-up";
    import ArrowUpFromLineIcon from "@lucide/svelte/icons/arrow-up-from-line";
    import ArrowUpToLineIcon from "@lucide/svelte/icons/arrow-up-to-line";
    import BracesIcon from "@lucide/svelte/icons/braces";
    import ClipboardPasteIcon from "@lucide/svelte/icons/clipboard-paste";
    import CopyIcon from "@lucide/svelte/icons/copy";
    import CopyPlusIcon from "@lucide/svelte/icons/copy-plus";
    import FilesIcon from "@lucide/svelte/icons/files";
    import LayoutTemplateIcon from "@lucide/svelte/icons/layout-template";
    import LinkIcon from "@lucide/svelte/icons/link";
    import ListTreeIcon from "@lucide/svelte/icons/list-tree";
    import PencilIcon from "@lucide/svelte/icons/pencil";
    import ScissorsIcon from "@lucide/svelte/icons/scissors";
    import ShapesIcon from "@lucide/svelte/icons/shapes";
    import SlidersHorizontalIcon from "@lucide/svelte/icons/sliders-horizontal";
    import TableRowsSplitIcon from "@lucide/svelte/icons/table-rows-split";
    import Trash2Icon from "@lucide/svelte/icons/trash-2";
    import UnlinkIcon from "@lucide/svelte/icons/unlink";
    import Menu from "../controls/Menu.svelte";
    import type { MenuItem, Submenu } from "../controls/MenuEntries.svelte";
    import type { MenuPoint } from "../controls/menu-point";
    import { SHORTCUT_KEY } from "../controls/shortcut-key";
    import { getShortcutHint } from "../controls/shortcuts";
    import type { Template } from "../document/template";
    import type { JsonValue } from "../document/value";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType } from "./field-types";
    import type { RowSide } from "./insert-place";

    interface Props {
        /** Button the menu hangs from, or the place of a right-click. The menu is open while there is one. */
        anchor: HTMLElement | MenuPoint | null;
        /** Value of the row. */
        value: JsonValue;
        type: FieldType;
        /** Entries that change the type. Empty for an item that has the type of its list. */
        typeItems: readonly (MenuItem | Submenu)[];
        isItem: boolean;
        /** Whether the structure is locked. Fields then stay as they are, items come and go. */
        isLocked: boolean;
        /** Whether something can be pasted below the row. */
        canPaste: boolean;
        /** Whether the value is a list that takes items. */
        canPasteInto: boolean;
        /** Whether the link of the value or of its items to a template can go. */
        canDetach: boolean;
        /** Whether the value follows a template. */
        isFollowing: boolean;
        /** Templates that the value could follow, as it has their structure. */
        matchingTemplates: readonly Template[];
        /** Note on what follows the template together with the value. Undefined for nothing else. */
        attachHint?: string;
        /** Name of the template that the value or its items follow. Undefined for none. */
        linkedTemplateName?: string;
        /** Whether the template around the value does not have the field. */
        isExtra: boolean;
        /** Name of the entry that adds the extra fields of the value to its template. Undefined without any. */
        updateLabel?: string;
        /** Name of the entry that edits the field in every copy of its template. Undefined where that is not possible. */
        copiesLabel?: string;
        /** Whether a value can be added beside the row. */
        canInsert: boolean;
        isFirst: boolean;
        isLast: boolean;
        onClose: () => void;
        onRename: () => void;
        /** Show the menu of item types of the list. */
        onChangeItemType: () => void;
        onOpenSettings: () => void;
        onMakeTemplate: () => void;
        onUpdateTemplate: () => void;
        /** Add an extra field to the template around it. */
        onAddToTemplate: () => void;
        onDetach: () => void;
        /** Receives the template to follow. */
        onAttach: (template: Template) => void;
        /** Show the template that the value or its items follow. */
        onOpenTemplate: () => void;
        /** Edit the field in every copy of its template. */
        onEditCopies: () => void;
        onCut: () => void;
        onCopy: () => void;
        /** Copy the value without its name. */
        onCopyValue: () => void;
        /** Paste below the row. */
        onPaste: () => void;
        /** Ask for JSON to add to the list. */
        onPasteInto: () => void;
        /** Add a value beside the row. */
        onInsert: (side: RowSide) => void;
        onDuplicate: () => void;
        /** Receives -1 for up, 1 for down. */
        onMove: (step: -1 | 1) => void;
        onMoveToTop: () => void;
        onMoveToBottom: () => void;
        onRemove: () => void;
    }

    let props: Props = $props();

    const groups = $derived.by((): (MenuItem | Submenu)[][] => {
        const { value, attachHint } = props;
        const rename: MenuItem = {
            label: "Rename",
            icon: PencilIcon,
            hint: getShortcutHint("rename"),
            onSelect: props.onRename,
        };
        const changeType: Submenu = { label: "Types", icon: ShapesIcon, groups: [[...props.typeItems]] };
        const changeItemType: MenuItem = {
            label: "Change item type",
            icon: ListTreeIcon,
            onSelect: props.onChangeItemType,
        };
        const copyValue: MenuItem = {
            label: "Copy value",
            icon: BracesIcon,
            hint: getShortcutHint("copyValue"),
            onSelect: props.onCopyValue,
        };
        const settings: MenuItem = {
            label: "Settings",
            icon: SlidersHorizontalIcon,
            onSelect: props.onOpenSettings,
        };
        const makeTemplate: MenuItem = {
            label: "Make template...",
            icon: LayoutTemplateIcon,
            onSelect: props.onMakeTemplate,
        };
        const addToTemplate: MenuItem = {
            label: "Add to template",
            icon: CopyPlusIcon,
            onSelect: props.onAddToTemplate,
        };
        const update: MenuItem = {
            label: props.updateLabel ?? "",
            icon: CopyPlusIcon,
            onSelect: props.onUpdateTemplate,
        };
        const openTemplate: MenuItem = {
            label: `Edit ${props.linkedTemplateName}`,
            icon: LayoutTemplateIcon,
            onSelect: props.onOpenTemplate,
        };
        const editCopies: MenuItem = {
            label: props.copiesLabel ?? "",
            icon: TableRowsSplitIcon,
            onSelect: props.onEditCopies,
        };
        const detach: MenuItem = {
            label: "Detach from template",
            icon: UnlinkIcon,
            onSelect: props.onDetach,
        };
        const attachItems = props.matchingTemplates.map((template): MenuItem => ({
            label: template.name,
            icon: LayoutTemplateIcon,
            hint: attachHint,
            onSelect: () => props.onAttach(template),
        }));
        const attach: MenuItem | Submenu =
            attachItems.length === 1
                ? { ...attachItems[0], label: `Attach to ${attachItems[0].label}`, icon: LinkIcon }
                : { label: "Attach to template", icon: LinkIcon, groups: [attachItems] };
        const isContainer = value.kind === "object" || value.kind === "list";
        const canMakeTemplate = isContainer && !props.isFollowing;
        const hasSettings = !props.isItem || getFieldTypeLook(props.type).settings !== undefined;
        const copyItems = props.copiesLabel === undefined ? [] : [editCopies];
        const structureItems = [
            ...(props.isItem ? [] : [rename]),
            ...(props.typeItems.length === 0 ? [] : [changeType]),
            ...(value.kind === "list" ? [changeItemType] : []),
            ...(hasSettings ? [settings] : []),
            ...(canMakeTemplate ? [makeTemplate] : []),
            ...(attachItems.length === 0 ? [] : [attach]),
            ...(props.updateLabel === undefined ? [] : [update]),
            ...(props.isExtra ? [addToTemplate] : []),
            ...copyItems,
            ...(props.linkedTemplateName === undefined ? [] : [openTemplate]),
            ...(props.canDetach ? [detach] : []),
        ];
        const cut: MenuItem = {
            label: "Cut",
            icon: ScissorsIcon,
            hint: `${SHORTCUT_KEY}+X`,
            onSelect: props.onCut,
        };
        const paste: MenuItem = {
            label: "Paste",
            icon: ClipboardPasteIcon,
            hint: `${SHORTCUT_KEY}+V`,
            onSelect: props.onPaste,
        };
        const pasteInto: MenuItem = {
            label: "Paste JSON...",
            icon: ClipboardPasteIcon,
            onSelect: props.onPasteInto,
        };
        const noun = props.isItem ? "item" : "field";
        const insertItems: MenuItem[] = [
            {
                label: `Insert ${noun} above`,
                icon: ArrowUpFromLineIcon,
                hint: getShortcutHint("insertAbove"),
                onSelect: () => props.onInsert("above"),
            },
            {
                label: `Insert ${noun} below`,
                icon: ArrowDownFromLineIcon,
                hint: getShortcutHint("insertBelow"),
                onSelect: () => props.onInsert("below"),
            },
        ];
        const isFixed = props.isLocked && !props.isItem;
        const firstGroups = [
            props.canInsert ? insertItems : [],
            props.isLocked ? copyItems : structureItems,
            [
                ...(isFixed ? [] : [cut]),
                { label: "Copy", icon: CopyIcon, hint: `${SHORTCUT_KEY}+C`, onSelect: props.onCopy },
                ...(props.isItem ? [] : [copyValue]),
                ...(props.canPaste ? [paste] : []),
                ...(props.canPasteInto ? [pasteInto] : []),
            ],
        ].filter((entries) => entries.length > 0);
        if (isFixed) {
            return firstGroups;
        }
        return [
            ...firstGroups,
            [
                { label: "Duplicate", icon: FilesIcon, onSelect: props.onDuplicate },
                {
                    label: "Move up",
                    icon: ArrowUpIcon,
                    hint: getShortcutHint("moveUp"),
                    isDisabled: props.isFirst,
                    onSelect: () => props.onMove(-1),
                },
                {
                    label: "Move down",
                    icon: ArrowDownIcon,
                    hint: getShortcutHint("moveDown"),
                    isDisabled: props.isLast,
                    onSelect: () => props.onMove(1),
                },
                {
                    label: "Move to top",
                    icon: ArrowUpToLineIcon,
                    isDisabled: props.isFirst,
                    onSelect: props.onMoveToTop,
                },
                {
                    label: "Move to bottom",
                    icon: ArrowDownToLineIcon,
                    isDisabled: props.isLast,
                    onSelect: props.onMoveToBottom,
                },
            ],
            [{ label: "Remove", icon: Trash2Icon, hint: "Del", isDestructive: true, onSelect: props.onRemove }],
        ];
    });
</script>

<Menu anchor={props.anchor} {groups} onClose={props.onClose} />
