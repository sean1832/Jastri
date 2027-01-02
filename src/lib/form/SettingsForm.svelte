<script lang="ts">
    import Select from "../controls/Select.svelte";
    import type { SelectItem } from "../controls/Select.svelte";
    import { changeSettings, replaceValue } from "../document/edits";
    import type { Edit } from "../document/edits";
    import type { PathStyle } from "../document/file-path-text";
    import { IDENTIFIER_FORMATS, isUuidFormat } from "../document/identifier-text";
    import type { IdentifierFormat, IdentifierStyle } from "../document/identifier-text";
    import type { NamedField } from "../document/named-field";
    import { buildResult } from "../document/results";
    import type { FormulaDetails } from "../document/results";
    import type { Settings, Shape } from "../document/shape";
    import type { Field, JsonValue } from "../document/value";
    import type { ResultValue } from "../formula/calculation";
    import { usesOwnField } from "../formula/field-path";
    import type { FieldPath } from "../formula/field-path";
    import { getFieldTypeLook } from "./field-types";
    import type { FieldType, SettingName } from "./field-types";
    import FormulaEditor from "./FormulaEditor.svelte";
    import NumberBox from "./NumberBox.svelte";
    import OptionsBox from "./OptionsBox.svelte";
    import SettingCheckbox from "./SettingCheckbox.svelte";
    import { MIXED_TEXT, findSharedSettings } from "./shared-settings";
    import { findSliderRange } from "./slider-range";
    import { buildVisit } from "./visit";

    interface Props {
        /** Ids of the values that the settings are for, at least one. A change goes to all of them. */
        valueIds: readonly number[];
        /** Type of all the values. */
        type: FieldType;
        /** Settings of each value, in the same order. */
        shapes: readonly Shape[];
        /** Fields beside the value that a formula can name, and its result. Undefined when it takes no formula. */
        formulaDetails?: FormulaDetails;
        /** Field that alone has the formula. Undefined when the formula is for several. */
        formulaField?: Field;
        /** Finds the field that a path of the formula leads to. Undefined when there is nothing to rename. */
        findNamedField: (path: FieldPath) => NamedField | undefined;
        /** Receives a field that the formula names, and its new key. */
        onRename: (field: NamedField, newKey: string) => void;
        /** Edits with the same visit are one undo step. */
        onEdit: (edit: Edit, visit?: number) => void;
        /** Receives the new style of each ID. The IDs in the field change with it. */
        onChangeIdentifierStyles: (styles: ReadonlyMap<number, IdentifierStyle>) => void;
        /** Receives the new style of the file paths. The paths in the field change with it. */
        onChangePathStyle: (valueIds: readonly number[], style: PathStyle) => void;
    }

    const LABELS: Readonly<Record<SettingName, string>> = {
        formula: "Formula",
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

    let {
        valueIds,
        type,
        shapes,
        formulaDetails,
        formulaField,
        findNamedField,
        onRename,
        onEdit,
        onChangeIdentifierStyles,
        onChangePathStyle,
    }: Props = $props();

    let visit = 0;
    let valueBefore: JsonValue | undefined; // of the formula field, without the results of a formula that is being typed

    const [firstId] = $derived(valueIds);
    const { shape, mixedNames } = $derived(findSharedSettings(shapes));
    const settings = $derived((getFieldTypeLook(type).settings ?? []).filter(isOffered));
    const hasCrossed = $derived(shapes.some(isCrossed));
    const unfitShape = $derived(shapes.find((one) => findSliderRange(one) === null)); // has no room for a slider
    const stepProblem = $derived(shapes.map(findStepProblem).find((problem) => problem !== null) ?? null);
    const stepPlaceholder = $derived.by(() => {
        const defaultSteps = new Set(shapes.map((one) => findSliderRange({ ...one, step: undefined })?.step));
        const [defaultStep = ""] = defaultSteps;
        return defaultSteps.size === 1 ? defaultStep : "";
    });
    const formatText = $derived.by(() => {
        return mixedNames.has("identifierFormat") ? MIXED_TEXT : FORMAT_LABELS[shape.identifierFormat ?? "uuidV4"];
    });
    const pathText = $derived.by(() => {
        if (mixedNames.has("isFullPath")) {
            return MIXED_TEXT;
        }
        return shape.isFullPath ? "Full" : "Relative";
    });

    function isOffered(name: SettingName): boolean {
        return name !== "formula" || formulaDetails !== undefined;
    }

    function isCrossed({ minimum, maximum }: Shape): boolean {
        return minimum !== undefined && maximum !== undefined && Number(minimum) > Number(maximum);
    }

    function findSliderNeed(one: Shape): string {
        if (one.formula !== undefined) {
            return "Not for the result of a formula";
        }
        if (one.minimum === undefined || one.maximum === undefined) {
            return "Needs a min and a max";
        }
        return one.isInteger && !isCrossed(one) ? "Needs two integers in range" : "Needs a max above the min";
    }

    function findStepProblem({ step, isInteger }: Shape): string | null {
        if (step === undefined) {
            return null;
        }
        if (Number(step) <= 0) {
            return "Step must be more than 0.";
        }
        return isInteger && !Number.isInteger(Number(step)) ? "Step must be an integer." : null;
    }

    function change(settings: Settings, editVisit?: number): void {
        onEdit((document) => {
            return valueIds.reduce((current, id) => changeSettings(current, id, settings), document);
        }, editVisit);
    }

    function changeFormula(formula: string | undefined, isNewStep: boolean): void {
        if (isNewStep) {
            visit = buildVisit();
        }
        const field = formulaField;
        const oldFormula = shape.formula;
        if (field !== undefined && (oldFormula === undefined || usesOwnField(oldFormula, field.key))) {
            valueBefore = field.value; // no result has replaced it, and an undo may have changed it
        }
        const oldValue = valueBefore;
        const isOnce = formula !== undefined && field !== undefined && usesOwnField(formula, field.key);
        if (!isOnce || oldValue === undefined) {
            change({ formula }, visit);
            return;
        }
        // `discount` on the way to `discount + quantity` was a formula too, and its result is in the field
        onEdit((document) => {
            return replaceValue(changeSettings(document, oldValue.id, { formula }), oldValue.id, oldValue);
        }, visit);
    }

    function setOnce(field: Field, result: ResultValue): void {
        const { id } = field.value;
        const newValue = buildResult(result, id);
        visit = buildVisit();
        onEdit((document) => {
            return replaceValue(changeSettings(document, id, { formula: undefined }), id, newValue);
        }, visit);
    }

    // each ID keeps the part of its style that the user did not change
    function changeIdentifierStyles(buildStyle: (oldStyle: IdentifierStyle) => IdentifierStyle): void {
        onChangeIdentifierStyles(new Map(valueIds.map((id, index) => [id, buildStyle(shapes[index])])));
    }

    function pickFormat(picked: string): void {
        const format = IDENTIFIER_FORMATS.find((known) => known === picked);
        changeIdentifierStyles(({ isCompact }) => ({
            identifierFormat: format === "uuidV4" ? undefined : format, // the default
            isCompact: isUuidFormat(format) ? isCompact : undefined,
        }));
    }

    function setHyphens(hasHyphens: boolean): void {
        changeIdentifierStyles(({ identifierFormat }) => ({
            identifierFormat,
            isCompact: hasHyphens ? undefined : true,
        }));
    }

    function toSetting(text: string): string | undefined {
        return text === "" ? undefined : text;
    }
</script>

{#snippet numberSetting(name: "minimum" | "maximum" | "step", placeholder: string, problem: string | null)}
    <div class="grid content-start gap-1">
        <label for={`settings-${firstId}-${name}`}>{LABELS[name]}</label>
        <NumberBox
            id={`settings-${firstId}-${name}`}
            label={LABELS[name]}
            text={shape[name] ?? ""}
            placeholder={mixedNames.has(name) ? MIXED_TEXT : placeholder}
            {problem}
            onInput={(text) => change({ [name]: toSetting(text) }, visit)}
        />
    </div>
{/snippet}

{#snippet checkboxSetting(name: "isInteger" | "isSlider", isDisabled: boolean)}
    <SettingCheckbox
        id={`settings-${firstId}-${name}`}
        label={LABELS[name]}
        isChecked={shape[name] === true}
        isMixed={mixedNames.has(name)}
        {isDisabled}
        class="col-span-2"
        onChange={(isChecked) => change({ [name]: isChecked || undefined })}
    />
{/snippet}

{#if settings.length > 0}
    <div role="presentation" class="grid grid-cols-2 gap-3" onfocusin={() => (visit = buildVisit())}>
        {#each settings as name (name)}
            {#if name === "formula" && formulaDetails !== undefined}
                {const field = $derived(formulaField)}
                <div role="presentation" class="col-span-2 grid gap-1" onfocusin={() => (valueBefore = field?.value)}>
                    <span>{LABELS[name]}</span>
                    <FormulaEditor
                        id={`settings-${firstId}-${name}`}
                        label={LABELS[name]}
                        formula={shape.formula}
                        details={formulaDetails}
                        onInput={changeFormula}
                        onSetOnce={field === undefined ? undefined : (result) => setOnce(field, result)}
                        {findNamedField}
                        {onRename}
                    />
                </div>
            {:else if name === "options"}
                <div class="col-span-2 grid gap-1">
                    <label for={`settings-${firstId}-${name}`}>{LABELS[name]}</label>
                    <OptionsBox
                        id={`settings-${firstId}-${name}`}
                        options={shape.options}
                        onInput={(options) => change({ options }, visit)}
                    />
                </div>
            {:else if name === "identifierFormat"}
                <div class="col-span-2 grid justify-items-start gap-1">
                    <span>{LABELS[name]}</span>
                    <Select
                        label={LABELS[name]}
                        text={formatText}
                        value={mixedNames.has(name) ? "" : (shape.identifierFormat ?? "uuidV4")}
                        groups={[FORMAT_ITEMS]}
                        class="border-input bg-box border"
                        onSelect={pickFormat}
                    />
                </div>
            {:else if name === "isCompact" && shapes.every((one) => isUuidFormat(one.identifierFormat))}
                <SettingCheckbox
                    id={`settings-${firstId}-${name}`}
                    label={LABELS[name]}
                    isChecked={!shape.isCompact}
                    isMixed={mixedNames.has(name)}
                    class="col-span-2"
                    onChange={setHyphens}
                />
            {:else if name === "isFullPath"}
                <div class="col-span-2 grid justify-items-start gap-1">
                    <span>{LABELS[name]}</span>
                    <Select
                        label={LABELS[name]}
                        text={pathText}
                        value={mixedNames.has(name) ? "" : pathText.toLowerCase()}
                        groups={[PATH_ITEMS]}
                        class="border-input bg-box border"
                        onSelect={(picked) => {
                            onChangePathStyle(valueIds, { isFullPath: picked === "full" ? true : undefined });
                        }}
                    />
                </div>
            {:else if name === "minimum"}
                {@render numberSetting(name, "None", hasCrossed ? "Min must not be more than Max." : null)}
            {:else if name === "maximum"}
                {@render numberSetting(name, "None", hasCrossed ? "Max must not be less than Min." : null)}
            {:else if name === "isInteger"}
                {@render checkboxSetting(name, false)}
            {:else if name === "isSlider"}
                <!-- it stays in place with a formula, or the formula box would move on the first letter -->
                {@render checkboxSetting(name, unfitShape !== undefined || shape.formula !== undefined)}
            {:else if name === "step" && unfitShape !== undefined}
                <p class="text-muted-foreground col-span-2 -mt-2 ml-6 text-xs">{findSliderNeed(unfitShape)}</p>
            {:else if name === "step" && shape.isSlider}
                {@render numberSetting(name, stepPlaceholder, stepProblem)}
            {/if}
        {/each}
    </div>
{/if}
