<script lang="ts">
    import Checkbox from "../controls/Checkbox.svelte";
    import Select from "../controls/Select.svelte";
    import type { SelectItem } from "../controls/Select.svelte";
    import { changeSettings } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { PathStyle } from "../document/file-path-text";
    import { IDENTIFIER_FORMATS, isUuidFormat } from "../document/identifier-text";
    import type { IdentifierFormat, IdentifierStyle } from "../document/identifier-text";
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
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives the new style of an ID. The IDs in the field change with it. */
        onChangeIdentifierStyle: (style: IdentifierStyle) => void;
        /** Receives the new style of a file path. The paths in the field change with it. */
        onChangePathStyle: (style: PathStyle) => void;
    }

    const LABELS: Readonly<Record<SettingName, string>> = {
        options: "Options, one per line",
        minimum: "Min",
        maximum: "Max",
        isInteger: "Integer only",
        isSlider: "Show as slider",
        step: "Step",
        identifierFormat: "Format",
        isCompact: "Hyphens",
        isFullPath: "Path",
    };

    const FORMAT_LABELS: Readonly<Record<IdentifierFormat, string>> = {
        uuidV4: "UUID v4",
        uuidV7: "UUID v7",
        ulid: "ULID",
        nanoId: "Nano ID",
    };
    const FORMAT_DESCRIPTIONS: Readonly<Record<IdentifierFormat, string>> = {
        uuidV4: "Random. The most common format.",
        uuidV7: "Sorts by the time an ID was made.",
        ulid: "Sorts by time like UUID v7, but shorter.",
        nanoId: "Random, and the shortest with 21 characters.",
    };
    const FORMAT_ITEMS: readonly SelectItem[] = IDENTIFIER_FORMATS.map((format) => {
        return { value: format, label: FORMAT_LABELS[format], description: FORMAT_DESCRIPTIONS[format] };
    });

    const PATH_ITEMS: readonly SelectItem[] = [
        {
            value: "relative",
            label: "Relative",
            description: "Starts at the folder of the JSON file, so you can move or share that folder.",
        },
        {
            value: "full",
            label: "Full",
            description: "Starts at the drive, so it works wherever the JSON file is on this computer.",
        },
    ];

    let { valueId, type, shape, onEdit, onChangeIdentifierStyle, onChangePathStyle }: Props = $props();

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

    function pickFormat(picked: string): void {
        const format = IDENTIFIER_FORMATS.find((known) => known === picked);
        onChangeIdentifierStyle({
            identifierFormat: format === "uuidV4" ? undefined : format, // the default
            isCompact: isUuidFormat(format) ? shape.isCompact : undefined,
        });
    }

    function setHyphens(hasHyphens: boolean): void {
        onChangeIdentifierStyle({
            identifierFormat: shape.identifierFormat,
            isCompact: hasHyphens ? undefined : true,
        });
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
            {:else if name === "identifierFormat"}
                <div class="col-span-2 grid justify-items-start gap-1">
                    <span>{LABELS[name]}</span>
                    <Select
                        label={LABELS[name]}
                        text={FORMAT_LABELS[shape.identifierFormat ?? "uuidV4"]}
                        value={shape.identifierFormat ?? "uuidV4"}
                        groups={[FORMAT_ITEMS]}
                        class="border-input bg-box border"
                        onSelect={pickFormat}
                    />
                </div>
            {:else if name === "isCompact" && isUuidFormat(shape.identifierFormat)}
                <label class="col-span-2 flex items-center gap-2">
                    <Checkbox
                        id={`settings-${valueId}-${name}`}
                        checked={!shape.isCompact}
                        onchange={(event) => setHyphens(event.currentTarget.checked)}
                    />
                    {LABELS[name]}
                </label>
            {:else if name === "isFullPath"}
                <div class="col-span-2 grid justify-items-start gap-1">
                    <span>{LABELS[name]}</span>
                    <Select
                        label={LABELS[name]}
                        text={shape.isFullPath ? "Full" : "Relative"}
                        value={shape.isFullPath ? "full" : "relative"}
                        groups={[PATH_ITEMS]}
                        class="border-input bg-box border"
                        onSelect={(picked) => onChangePathStyle({ isFullPath: picked === "full" ? true : undefined })}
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
    </div>
{/if}
