<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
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
        /** Id of the value that the settings are for. */
        valueId: number;
        type: FieldType;
        shape: Shape;
        /** Which values the settings reach, such as "Applies to every item". Undefined for this value alone. */
        reach?: string;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
    }

    const LABELS: Readonly<Record<SettingName, string>> = {
        options: "Options, one per line",
        minimum: "Min",
        maximum: "Max",
        isInteger: "Integer only",
        isSlider: "Show as slider",
        step: "Step",
    };

    let { valueId, type, shape, reach, onEdit }: Props = $props();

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
    <div class="grid content-start gap-1">
        <label for={`settings-${valueId}-${name}`}>{LABELS[name]}</label>
        <NumberBox
            id={`settings-${valueId}-${name}`}
            label={LABELS[name]}
            text={shape[name] ?? ""}
            {placeholder}
            {problem}
            onInput={(text) => change({ [name]: toSetting(text) }, visit)}
        />
    </div>
{/snippet}

{#snippet checkboxSetting(name: "isInteger" | "isSlider", isDisabled: boolean)}
    <label class={["col-span-2 flex items-center gap-2", isDisabled && "text-muted-foreground"]}>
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
    <div role="presentation" class="grid grid-cols-2 gap-3" onfocusin={() => (visit = buildVisit())}>
        {#each settings as name (name)}
            {#if name === "options"}
                <div class="col-span-2 grid gap-1">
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
                {@render checkboxSetting(name, false)}
            {:else if name === "isSlider"}
                {@render checkboxSetting(name, sliderRange === null)}
            {:else if name === "step" && sliderRange === null}
                <p class="text-muted-foreground col-span-2 -mt-2 ml-6 text-xs">{sliderNeed}</p>
            {:else if name === "step" && shape.isSlider}
                {@render numberSetting(name, defaultStep ?? "", stepProblem)}
            {/if}
        {/each}
        {#if reach !== undefined}
            <p class="text-muted-foreground col-span-2 text-xs wrap-anywhere">{reach}</p>
        {/if}
    </div>
{:else}
    <p class="text-muted-foreground">No settings for this type.</p>
{/if}
