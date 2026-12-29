<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
    import Popover from "../controls/Popover.svelte";
    import { changeSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { Settings, Shape } from "../document/shape";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType, SettingName } from "./field-types";
    import NumberBox from "./NumberBox.svelte";
    import OptionsBox from "./OptionsBox.svelte";
    import { findSliderRange } from "./slider-range";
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
        /** Whether the value is inside a list, whose items share their settings. */
        isShared: boolean;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Runs on Escape, before `onClose`. */
        onEscape: () => void;
        onClose: () => void;
    }

    const LABELS: Readonly<Record<SettingName, string>> = {
        options: "Options, one per line",
        minimum: "Min",
        maximum: "Max",
        isInteger: "Integer only",
        isSlider: "Show as slider",
        step: "Step",
    };

    let { anchor, valueId, label, type, shape, isShared, onEdit, onEscape, onClose }: Props = $props();

    let visit = 0;

    const settings = $derived(getFieldTypeLook(type).settings ?? []);
    const isCrossed = $derived(
        shape.minimum !== undefined && shape.maximum !== undefined && Number(shape.minimum) > Number(shape.maximum),
    );
    const sliderRange = $derived(findSliderRange(shape));
    const hasBothLimits = $derived(shape.minimum !== undefined && shape.maximum !== undefined);
    const sliderNeed = $derived.by(() => {
        if (!hasBothLimits) {
            return "Needs a min and a max";
        }
        return shape.isInteger && !isCrossed ? "Needs two integers in range" : "Needs a max above the min";
    });
    const stepProblem = $derived.by(() => {
        if (shape.step === undefined) {
            return null;
        }
        if (Number(shape.step) <= 0) {
            return "Step must be more than 0.";
        }
        return shape.isInteger && !Number.isInteger(Number(shape.step)) ? "Step must be an integer." : null;
    });
    const defaultStep = $derived(findSliderRange({ ...shape, step: undefined })?.step);

    function change(settings: Settings, editVisit?: number): void {
        onEdit((document) => changeSettings(document, valueId, settings), editVisit);
    }

    function toSetting(text: string): string | undefined {
        return text === "" ? undefined : text;
    }
</script>

{#snippet numberSetting(name: "minimum" | "maximum" | "step", placeholder: string, problem: string | null)}
    <div class="flex items-center justify-between gap-2">
        <label for={`settings-${valueId}-${name}`}>{LABELS[name]}</label>
        <NumberBox
            id={`settings-${valueId}-${name}`}
            class="w-32"
            label={LABELS[name]}
            text={shape[name] ?? ""}
            {placeholder}
            {problem}
            onInput={(text) => change({ [name]: toSetting(text) }, visit)}
        />
    </div>
{/snippet}

{#snippet checkboxSetting(name: "isInteger" | "isSlider", isDisabled: boolean, className: string)}
    <label class={["flex h-7 items-center gap-2", isDisabled && "text-muted-foreground", className]}>
        <Checkbox
            id={`settings-${valueId}-${name}`}
            checked={shape[name] === true}
            disabled={isDisabled}
            onchange={(event) => change({ [name]: event.currentTarget.checked || undefined })}
        />
        {LABELS[name]}
    </label>
{/snippet}

{#if settings.length > 0}
    <Popover {anchor} align="end" label={`Settings of ${label}`} class="p-2.5" {onEscape} {onClose}>
        <div
            role="presentation"
            class="grid grid-cols-[auto_auto] gap-x-4 gap-y-2"
            onfocusin={() => (visit = buildVisit())}
        >
            {#each settings as name (name)}
                {#if name === "options"}
                    <div class="col-span-2 grid w-64 gap-1">
                        <label for={`settings-${valueId}-${name}`}>{LABELS[name]}</label>
                        <OptionsBox
                            id={`settings-${valueId}-${name}`}
                            options={shape.options}
                            onInput={(options) => change({ options }, visit)}
                        />
                    </div>
                {:else if name === "minimum"}
                    {@render numberSetting(name, "None", isCrossed ? "Min must not be more than Max." : null)}
                {:else if name === "maximum"}
                    {@render numberSetting(name, "None", isCrossed ? "Max must not be less than Min." : null)}
                {:else if name === "isInteger"}
                    {@render checkboxSetting(name, false, "col-span-2")}
                {:else if name === "isSlider"}
                    {@render checkboxSetting(name, sliderRange === null, "")}
                {:else if name === "step" && sliderRange === null}
                    <span class="text-muted-foreground flex items-center justify-end">{sliderNeed}</span>
                {:else if name === "step" && shape.isSlider}
                    {@render numberSetting(name, defaultStep ?? "", stepProblem)}
                {/if}
            {/each}
            {#if isShared}
                <p class="text-muted-foreground col-span-2 text-xs">Applies to every item</p>
            {/if}
        </div>
    </Popover>
{/if}
