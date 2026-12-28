<script lang="ts">
    import Popover from "../controls/Popover.svelte";
    import { changeSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Shape } from "../document/shape";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType, SettingName } from "./field-types";
    import NumberBox from "./NumberBox.svelte";
    import { buildVisit } from "./visit";

    interface Props {
        /** Button the form hangs from. */
        anchor: HTMLElement;
        /** Id of the value that the settings are for. */
        valueId: number;
        /** Name of the value. */
        label: string;
        type: FieldType;
        shape: Shape;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Runs on Escape, before `onClose`. */
        onEscape: () => void;
        onClose: () => void;
    }

    const LABELS: Readonly<Record<SettingName, string>> = {
        minimum: "Min",
        maximum: "Max",
    };

    const CROSSED_PROBLEMS: Readonly<Record<SettingName, string>> = {
        minimum: "Min must not be more than Max.",
        maximum: "Max must not be less than Min.",
    };

    let { anchor, valueId, label, type, shape, onEdit, onEscape, onClose }: Props = $props();

    let visit = 0;

    const settings = $derived(getFieldTypeLook(type).settings ?? []);
    const isCrossed = $derived(
        shape.minimum !== undefined && shape.maximum !== undefined && Number(shape.minimum) > Number(shape.maximum),
    );

    function changeLimit(name: SettingName, text: string): void {
        const limit = text === "" ? undefined : text;
        onEdit((document) => changeSettings(document, valueId, { [name]: limit }), visit);
    }
</script>

{#if settings.length > 0}
    <Popover {anchor} align="end" label={`Settings of ${label}`} class="p-2.5" {onEscape} {onClose}>
        <div role="presentation" class="flex gap-4" onfocusin={() => (visit = buildVisit())}>
            {#each settings as name (name)}
                <div class="flex items-center gap-2">
                    <label for={`settings-${valueId}-${name}`}>{LABELS[name]}</label>
                    <NumberBox
                        id={`settings-${valueId}-${name}`}
                        class="w-32"
                        label={LABELS[name]}
                        text={shape[name] ?? ""}
                        placeholder="None"
                        problem={isCrossed ? CROSSED_PROBLEMS[name] : null}
                        onInput={(text) => changeLimit(name, text)}
                    />
                </div>
            {/each}
        </div>
    </Popover>
{/if}
