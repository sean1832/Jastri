<script lang="ts" module>
    import { getShowFileLabel } from "./file-note";

    const SHOW_LABEL = getShowFileLabel(navigator.userAgent);
</script>

<script lang="ts">
    import FileIcon from "@lucide/svelte/icons/file";
    import FolderOpenIcon from "@lucide/svelte/icons/folder-open";
    import FolderSearchIcon from "@lucide/svelte/icons/folder-search";
    import ImageIcon from "@lucide/svelte/icons/image";
    import { untrack } from "svelte";
    import { toast } from "svelte-sonner";
    import Button from "../controls/Button.svelte";
    import ValidationMessage from "../controls/ValidationMessage.svelte";
    import {
        findFileName,
        findImageType,
        findOtherComputer,
        resolveFilePath,
        restyleFilePath,
    } from "../document/file-path-text";
    import type { PathStyle } from "../document/file-path-text";
    import { buildFileNote } from "./file-note";
    import type { PreviewProblem } from "./file-note";
    import ImageThumbnail from "./ImageThumbnail.svelte";
    import type { FileAccess, FilePreview } from "./system-access";
    import TextBox from "./TextBox.svelte";

    interface Props {
        id: string;
        /** Name of the value, for screen readers. */
        label: string;
        /** Text as in the file. */
        text: string;
        /** Text in an empty box. */
        placeholder: string;
        /** Style of a picked path. */
        pathStyle: PathStyle;
        /** What is wrong with the text. Null when nothing is. */
        problem: string | null;
        /** Undefined in a browser. The box is then one for plain text. */
        files?: FileAccess;
        /** Full path of the folder of the JSON file. Null while the file was never saved. */
        folder: string | null;
        onInput: (text: string) => void;
    }

    const TYPING_PAUSE_MILLISECONDS = 300;

    let { id, label, text, placeholder, pathStyle, problem, files, folder, onInput }: Props = $props();

    const firstText = untrack(() => text); // not typed in this box

    let area: HTMLElement;
    let isInView = $state(false);
    let focusCount = $state(0); // of the window. The file may have changed meanwhile
    let found = $state.raw<{ readonly path: string; readonly preview: FilePreview } | null>(null);
    let imageUrl = $state<string | null>(null);
    let damagedUrl = $state<string | null>(null);

    const path = $derived(text === "" ? null : resolveFilePath(text, folder));
    const computer = $derived(path === null ? null : findOtherComputer(path, folder));
    const imageType = $derived(path === null ? null : findImageType(path));
    const preview = $derived(found !== null && found.path === path ? found.preview : null); // not that of the last path
    const previewProblem = $derived.by((): PreviewProblem | null => {
        if (text === "") {
            return null;
        }
        if (path === null) {
            return "unsavedFile";
        }
        if (computer !== null) {
            return "otherComputer";
        }
        if (preview?.kind === "problem") {
            return preview.problem;
        }
        return imageUrl !== null && imageUrl === damagedUrl ? "damagedImage" : null;
    });
    const note = $derived(
        previewProblem === null || files === undefined
            ? null
            : buildFileNote(previewProblem, { path: path ?? text, computer, showLabel: SHOW_LABEL }),
    );
    const FileTypeIcon = $derived(findImageType(text) === null ? FileIcon : ImageIcon);
    const messageIds = $derived(
        [problem !== null && `${id}-message`, note?.isMistake && `${id}-note`].filter(Boolean).join(" "),
    );

    $effect(() => {
        const observer = new IntersectionObserver((entries) => (isInView = entries.at(-1)?.isIntersecting ?? false));
        observer.observe(area);
        return () => observer.disconnect();
    });

    // only in view, as a long list can name thousands of files
    $effect(() => {
        void focusCount;
        if (path === null || computer !== null || !isInView) {
            return;
        }
        const pathToRead = path;
        const typeToRead = imageType;
        const isTyped = untrack(() => text !== firstText && found?.path !== pathToRead);
        const pause = isTyped ? TYPING_PAUSE_MILLISECONDS : 0;
        let isCurrent = true;
        const timer = setTimeout(async () => {
            const newPreview = await files?.readPreview(pathToRead, folder, typeToRead);
            if (isCurrent && newPreview !== undefined) {
                found = { path: pathToRead, preview: newPreview };
            }
        }, pause);
        return () => {
            isCurrent = false;
            clearTimeout(timer);
        };
    });

    // an image out of view gives its memory back
    $effect(() => {
        if (preview?.kind !== "image" || !isInView) {
            return;
        }
        const url = URL.createObjectURL(preview.image);
        imageUrl = url;
        return () => {
            imageUrl = null;
            URL.revokeObjectURL(url);
        };
    });

    $effect(() => {
        if (!isInView && untrack(() => found?.preview.kind === "image")) {
            found = null;
        }
    });

    async function chooseFile({ choose }: FileAccess): Promise<void> {
        const start = computer === null ? path : null; // the dialog would connect to the other computer
        try {
            const picked = await choose(start ?? folder ?? undefined);
            if (picked !== null) {
                onInput(restyleFilePath(picked, folder, pathStyle));
            }
        } catch {
            toast("Could not open the window to pick a file.", { id: "file-path" });
        }
    }

    async function showFile({ show }: FileAccess, pathToShow: string): Promise<void> {
        try {
            await show(pathToShow);
        } catch {
            toast("Could not show the file. It may have been moved or deleted.", { id: "file-path" });
        }
    }
</script>

<svelte:window onfocus={() => (focusCount += 1)} />

<div bind:this={area} class="grid min-w-0 gap-1">
    <ValidationMessage id={`${id}-message`} text={problem}>
        <TextBox
            {id}
            {text}
            {placeholder}
            hasSpellCheck={false}
            messageId={messageIds || undefined}
            start={files && symbol}
            controls={files && buttons}
            {onInput}
        />
    </ValidationMessage>
    {#if note !== null}
        <p
            id={`${id}-note`}
            role="status"
            class={["px-1.75 text-xs wrap-anywhere", note.isMistake ? "text-destructive" : "text-muted-foreground"]}
        >
            {note.text}
        </p>
    {/if}
</div>

{#snippet symbol()}
    {#if preview?.kind === "image" && imageUrl !== null && note === null}
        <ImageThumbnail
            id={`${id}-image`}
            url={imageUrl}
            fileName={findFileName(text)}
            sizeBytes={preview.image.size}
            onDamaged={() => (damagedUrl = imageUrl)}
        />
    {:else if text !== ""}
        <!-- as wide as an image, so the text stays in place when one shows -->
        <span class="text-muted-foreground ml-0.5 flex size-5.5 shrink-0 items-center justify-center">
            <FileTypeIcon class="size-3.5" />
        </span>
    {/if}
{/snippet}

{#snippet buttons()}
    {#if files}
        {#if path !== null && previewProblem !== "notFound"}
            <Button
                id={`${id}-show`}
                variant="ghost"
                class="text-muted-foreground size-6 p-0"
                data-tooltip={SHOW_LABEL}
                aria-label={`${SHOW_LABEL}, ${label}`}
                onclick={() => void showFile(files, path)}
            >
                <FolderSearchIcon />
            </Button>
        {/if}
        <Button
            id={`${id}-choose`}
            variant="ghost"
            class="text-muted-foreground size-6 p-0"
            data-tooltip="Choose a file"
            aria-label={`Choose a file for ${label}`}
            onclick={() => void chooseFile(files)}
        >
            <FolderOpenIcon />
        </Button>
    {/if}
{/snippet}
