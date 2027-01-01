<script lang="ts">
    import { onMount, tick } from "svelte";
    import { toast } from "svelte-sonner";
    import HoverTooltip from "./lib/controls/HoverTooltip.svelte";
    import QuestionDialog from "./lib/controls/QuestionDialog.svelte";
    import type { Choice, Question } from "./lib/controls/QuestionDialog.svelte";
    import { findCommand } from "./lib/controls/shortcuts";
    import type { FileCommand } from "./lib/controls/shortcuts";
    import Toaster from "./lib/controls/Toaster.svelte";
    import TextMenu from "./lib/controls/TextMenu.svelte";
    import { readClipboard } from "./lib/disk/clipboard";
    import { chooseOpenPaths, chooseSavePath } from "./lib/disk/file-dialog";
    import { followFileDrop } from "./lib/disk/file-drop";
    import { addRecentFile, readRecentFiles, writeRecentFiles } from "./lib/disk/recent-files";
    import type { RecentFile } from "./lib/disk/recent-files";
    import { FIRST_PANEL_VIEWS, readPanelView, writePanelView } from "./lib/disk/panel-view";
    import type { PanelName, PanelView } from "./lib/disk/panel-view";
    import { FIRST_PREFERENCES, readPreferences, writePreferences } from "./lib/disk/preferences";
    import type { Preferences } from "./lib/disk/preferences";
    import { FileError } from "./lib/disk/text-file";
    import { guardWindowClose } from "./lib/disk/window-close";
    import { setWindowTheme } from "./lib/disk/window-theme";
    import type { ThemeChoice } from "./lib/disk/window-theme";
    import type { JastriDocument } from "./lib/document/document";
    import type { Draft } from "./lib/document/draft";
    import { moveFilePaths } from "./lib/document/file-paths";
    import { toggleLock } from "./lib/document/lock";
    import type { SearchQuery } from "./lib/document/search";
    import { hasComments, minify } from "./lib/document/spacing";
    import { focusFirst } from "./lib/form/focus";
    import EditorScreen from "./lib/window/EditorScreen.svelte";
    import { findSearchSide } from "./lib/window/search-side";
    import type { SearchSide } from "./lib/window/search-side";
    import { buildOpenErrorMessage, buildSaveErrorMessage, buildSidecarErrorMessage } from "./lib/window/file-errors";
    import { buildNewFile, readOpenFile } from "./lib/window/open-file.svelte";
    import type { OpenFile } from "./lib/window/open-file.svelte";
    import { splitPath } from "./lib/window/path-parts";
    import { startTimer, stopAfterPaint } from "./lib/window/profile";
    import { buildSidecarPath } from "./lib/window/sidecar";
    import StartScreen from "./lib/window/StartScreen.svelte";
    import TabBar from "./lib/window/TabBar.svelte";
    import { Tabs } from "./lib/window/tabs.svelte";
    import NavigationPanel from "./lib/window/NavigationPanel.svelte";
    import TitleBar from "./lib/window/TitleBar.svelte";

    const REPEATABLE_COMMANDS: readonly FileCommand[] = [
        "undo",
        "redo",
        "findNext",
        "findPrevious",
        "olderTab",
        "newerTab",
        "leftTab",
        "rightTab",
        "moveTabLeft",
        "moveTabRight",
    ];

    const tabs = new Tabs();
    let recentFiles = $state.raw<readonly RecentFile[]>([]);
    let isFileOver = $state(false);
    let openErrorMessage = $state(""); // of the last file that was not opened
    let question = $state.raw<Question | null>(null);
    let preferences = $state.raw<Preferences>(FIRST_PREFERENCES);
    let sidePanel = $state.raw<PanelView>(FIRST_PANEL_VIEWS["side-panel"]);
    let navigationPanel = $state.raw<PanelView>(FIRST_PANEL_VIEWS["navigation-panel"]);
    let isProblemsPanelOpen = $state(false);
    let problemsHeight = $state(192); // in pixels
    let isSearchOpen = $state(false);
    let openedSide = $state<SearchSide>("form"); // side that the user was in when the search opened
    let focusedSide: SearchSide = "form"; // last one
    // stays for the next search
    let searchQuery = $state.raw<SearchQuery>({ text: "", isCaseSensitive: false, isWholeWord: false, scope: "all" });
    let isReplaceOpen = $state(false);
    let replaceText = $state(""); // stays too
    let jsonWidthFraction = $state(0.5); // beside the form
    let editor = $state<EditorScreen>();

    const searchSide = $derived(findSearchSide(tabs.shownFile?.view ?? "form", openedSide));

    onMount(() => {
        void loadRecentFiles();
        void loadPanels();
        void loadPreferences();
        const stopFileDrop = followFileDrop({
            onHover: (isOver) => {
                isFileOver = isOver;
            },
            onDrop: (paths) => {
                void openPaths(paths);
            },
        });
        const stopCloseGuard = guardWindowClose(confirmClose);
        return () => {
            void stopFileDrop();
            void stopCloseGuard();
        };
    });

    async function loadRecentFiles(): Promise<void> {
        recentFiles = await readRecentFiles();
    }

    // ============ open ============

    function openNewFile(): void {
        openErrorMessage = "";
        tabs.add(buildNewFile(tabs.files.map(({ name }) => name)));
    }

    async function chooseFiles(): Promise<void> {
        await openPaths(await chooseOpenPaths());
    }

    async function openPaths(paths: readonly string[]): Promise<void> {
        openErrorMessage = "";
        for (const path of paths) {
            await openPath(path);
        }
    }

    async function openPath(path: string): Promise<void> {
        const openFile = tabs.findFile(path);
        if (openFile !== undefined) {
            tabs.show(openFile);
            await rememberPath(path);
            return;
        }
        try {
            tabs.add(await readOpenFile(path));
            if (import.meta.env.MODE !== "production") {
                stopAfterPaint(startTimer("draw form"));
            }
        } catch (error) {
            openErrorMessage = `${openErrorMessage} ${buildOpenErrorMessage(path, error)}`.trim(); // one per file
            return;
        }
        await rememberPath(path);
    }

    function showTab(file: OpenFile | null): void {
        openErrorMessage = "";
        tabs.show(file);
    }

    async function reloadFile(file: OpenFile): Promise<void> {
        file.errorMessage = "";
        try {
            await file.reload();
        } catch (error) {
            file.errorMessage = buildOpenErrorMessage(file.place?.path ?? file.name, error);
        }
    }

    // ============ close ============

    async function closeTab(file: OpenFile): Promise<void> {
        if (question !== null) {
            return; // one question at a time
        }
        if (file.isUnsaved) {
            showTab(file);
            if (!(await confirmLeave(file))) {
                return;
            }
        }
        openErrorMessage = "";
        tabs.remove(file);
    }

    /** Whether the window may close. Asks once for all unsaved files. */
    async function confirmClose(): Promise<boolean> {
        if (question !== null) {
            return false; // one question at a time
        }
        const files = tabs.files.filter((file) => file.isUnsaved);
        if (files.length === 0) {
            return true;
        }
        if (files.length === 1) {
            showTab(files[0]);
            return confirmLeave(files[0]);
        }
        const answer = await ask({
            title: `Save the changes to ${files.length} files?`,
            text: `${files.map(({ name }) => name).join(", ")}. Your changes are lost if you don't save them.`,
            choices: [
                { label: "Don't save", answer: "discard", variant: "destructive" },
                { label: "Save all", answer: "save", variant: "primary" },
            ],
        });
        switch (answer) {
            case "discard":
                return true;
            case "save":
                return saveAll(files);
            default:
                return false;
        }
    }

    /** Whether the changes to a file are saved, or may be lost. */
    async function confirmLeave(file: OpenFile): Promise<boolean> {
        const answer = await ask({
            title: `Save the changes to ${file.name}?`,
            text: "Your changes are lost if you don't save them.",
            choices: [
                { label: "Don't save", answer: "discard", variant: "destructive" },
                { label: "Save", answer: "save", variant: "primary" },
            ],
        });
        switch (answer) {
            case "discard":
                return true;
            case "save":
                return saveAll([file]);
            default:
                return false;
        }
    }

    /** Whether every file is saved. Stops at the first one that is not, with its tab on screen. */
    async function saveAll(files: readonly OpenFile[]): Promise<boolean> {
        for (const file of files) {
            showTab(file); // a save may ask questions, or go to a line to fix
            await tick();
            await saveFile(file);
            if (file.isUnsaved) {
                return false; // failed or canceled
            }
        }
        return true;
    }

    function ask(content: Omit<Question, "onAnswer">): Promise<string | null> {
        return new Promise((resolve) => {
            question = {
                ...content,
                onAnswer: (answer) => {
                    question = null;
                    resolve(answer);
                },
            };
        });
    }

    async function minifyFile(file: OpenFile): Promise<void> {
        if (hasComments(file.document)) {
            const answer = await ask({
                title: `Minify ${file.name}?`,
                text: "This removes all of its comments.",
                choices: [{ label: "Minify", answer: "minify", variant: "destructive" }],
            });
            if (answer !== "minify") {
                return;
            }
        }
        file.edit(minify(file.document));
    }

    // ============ save ============

    async function saveFile(file: OpenFile): Promise<void> {
        file.takeTyping();
        if (file.isSaving) {
            return;
        }
        if (file.draft !== null) {
            await refuseDraft(file, file.draft);
            return;
        }
        if (file.place === null) {
            await saveFileAs(file);
            return;
        }
        const { path } = file.place;
        file.errorMessage = "";
        if (!(await confirmSidecar(file, path))) {
            return;
        }
        if (await saveData(file, path)) {
            await saveSidecar(file, path);
        }
    }

    // Jastri could not open the file again
    async function refuseDraft(file: OpenFile, { error }: Draft): Promise<void> {
        toast(`${file.name} was not saved. ${error.message}`, { id: "draft" });
        await editor?.goToMistake();
    }

    /** Whether the save may go on. Asks once what to do with the settings, when there are any to keep. */
    async function confirmSidecar(file: OpenFile, path: string): Promise<boolean> {
        if (!file.isSidecarUnsaved || file.sidecarChoice !== "ask") {
            return true;
        }
        const { name } = splitPath(buildSidecarPath(path));
        const isReplacing = file.sidecar.kind === "unreadable" && path === file.place?.path;
        let title = `Save field settings in ${name}?`;
        let saveChoice: Choice = { label: "Save", answer: "save", variant: "primary" };
        if (isReplacing) {
            title = `Replace ${name}?`; // a notice says why it was not loaded
            saveChoice = { label: "Replace", answer: "save", variant: "destructive" };
        }
        const answer = await ask({
            title,
            choices: [{ label: "Don't save", answer: "skip", variant: "secondary" }, saveChoice],
        });
        switch (answer) {
            case "save":
            case "skip":
                file.sidecarChoice = answer;
                return true;
            default:
                return false;
        }
    }

    /** Document to save in another folder, where its relative paths would lead elsewhere. Null when the user cancels. */
    async function confirmFilePaths(file: OpenFile, path: string): Promise<JastriDocument | null> {
        const { document, folder } = file;
        const newFolder = splitPath(path).folder || "/";
        const moved = folder === null ? null : moveFilePaths(document, folder, newFolder);
        if (moved === null || moved.changedCount === 0) {
            return document;
        }
        const answer = await ask({
            title: moved.changedCount === 1 ? "Update 1 file path?" : `Update ${moved.changedCount} file paths?`,
            text: "They start at the folder of the JSON file, which is another one now. Update them to lead to the same files.",
            choices: [
                { label: "Don't update", answer: "keep", variant: "secondary" },
                { label: "Update", answer: "update", variant: "primary" },
            ],
        });
        switch (answer) {
            case "update":
                return moved.document;
            case "keep":
                return document;
            default:
                return null;
        }
    }

    /** Whether the data is on disk. */
    async function saveData(file: OpenFile, path: string): Promise<boolean> {
        try {
            await file.save();
            return true;
        } catch (error) {
            if (error instanceof FileError && error.kind === "changedOnDisk") {
                return askToOverwrite(file, path);
            }
            file.errorMessage = buildSaveErrorMessage(path, error);
            return false;
        }
    }

    async function askToOverwrite(file: OpenFile, path: string): Promise<boolean> {
        const answer = await ask({
            title: `Overwrite ${file.name}?`,
            text: "Another program changed this file after you opened it. Saving replaces those changes.",
            choices: [{ label: "Overwrite", answer: "overwrite", variant: "destructive" }],
        });
        if (answer === "overwrite") {
            return writeFile(file, path);
        }
        await file.checkDisk(); // offers to reload
        return false;
    }

    async function saveSidecar(file: OpenFile, path: string): Promise<void> {
        try {
            await file.saveSidecar();
        } catch (error) {
            if (error instanceof FileError && error.kind === "changedOnDisk") {
                await askToOverwriteSidecar(file, path);
                return;
            }
            file.errorMessage = buildSidecarErrorMessage(buildSidecarPath(path), error);
        }
    }

    async function askToOverwriteSidecar(file: OpenFile, path: string): Promise<void> {
        const answer = await ask({
            title: `Overwrite ${file.sidecarName}?`,
            text: "It holds other field settings. Saving replaces them.",
            choices: [{ label: "Overwrite", answer: "overwrite", variant: "destructive" }],
        });
        if (answer !== "overwrite") {
            await file.checkDisk(); // offers to reload
            return;
        }
        try {
            await file.saveSidecar(true);
        } catch (error) {
            file.errorMessage = buildSidecarErrorMessage(buildSidecarPath(path), error);
        }
    }

    async function saveFileAs(file: OpenFile): Promise<void> {
        file.takeTyping();
        if (file.isSaving) {
            return;
        }
        if (file.draft !== null) {
            await refuseDraft(file, file.draft);
            return;
        }
        const path = await chooseSavePath(file.place?.path ?? `${file.name}.json`);
        if (path === null) {
            return;
        }
        const otherFile = tabs.findFile(path);
        if (otherFile !== undefined && otherFile !== file) {
            file.errorMessage = `${otherFile.name} must be closed before you replace it. It is open in another tab.`;
            return;
        }
        if (!(await confirmSidecar(file, path))) {
            return;
        }
        const moved = await confirmFilePaths(file, path);
        if (moved === null) {
            return;
        }
        const unmoved = file.document;
        file.edit(moved);
        if (!(await writeFile(file, path))) {
            if (moved !== unmoved && file.document === moved) {
                file.undo(); // the file stays in its folder
            }
            return;
        }
        if (file.sidecarChange === "changed") {
            await askToOverwriteSidecar(file, path); // left by the file that was replaced
            return;
        }
        await saveSidecar(file, path);
    }

    /** Whether the data is on disk. */
    async function writeFile(file: OpenFile, path: string): Promise<boolean> {
        file.errorMessage = "";
        try {
            await file.saveAs(path);
        } catch (error) {
            file.errorMessage = buildSaveErrorMessage(path, error);
            return false;
        }
        await rememberPath(path);
        return true;
    }

    function runShortcut(event: KeyboardEvent): void {
        const command = findCommand("file", event);
        if (command === null) {
            return;
        }
        event.preventDefault(); // the web view has its own, such as saving the page
        const isHeld = event.repeat && !REPEATABLE_COMMANDS.includes(command);
        // the form asks questions too. The windows of the Help menu cover the file, so nothing may change behind them
        const isAsking = document.querySelector("[role=alertdialog], [data-blocks-shortcuts]") !== null;
        if (isAsking || isHeld) {
            return;
        }
        runCommand(command);
    }

    function runCommand(command: FileCommand): void {
        switch (command) {
            case "new":
                openNewFile();
                break;
            case "open":
                void chooseFiles();
                break;
            case "save":
                if (tabs.shownFile !== null) {
                    void saveFile(tabs.shownFile);
                }
                break;
            case "saveAs":
                if (tabs.shownFile !== null) {
                    void saveFileAs(tabs.shownFile);
                }
                break;
            case "close":
                if (tabs.shownFile !== null) {
                    void closeTab(tabs.shownFile);
                }
                break;
            case "undo":
                tabs.shownFile?.undo();
                break;
            case "redo":
                tabs.shownFile?.redo();
                break;
            case "find":
            case "replace":
            case "findNext":
            case "findPrevious":
                void runSearchCommand(command);
                break;
            case "toggleSidePanel":
                if (tabs.shownFile !== null) {
                    void changeSidePanel({ ...sidePanel, isOpen: !sidePanel.isOpen });
                }
                break;
            case "toggleNavigationPanel":
                if (tabs.shownFile !== null) {
                    void toggleNavigationPanel(tabs.shownFile);
                }
                break;
            case "toggleProblemsPanel":
                if (tabs.shownFile !== null) {
                    void toggleProblemsPanel(tabs.shownFile);
                }
                break;
            case "olderTab":
            case "newerTab":
            case "leftTab":
            case "rightTab":
                openErrorMessage = "";
                tabs.move(command);
                break;
            case "moveTabLeft":
                void moveShownTab(-1);
                break;
            case "moveTabRight":
                void moveShownTab(1);
                break;
            default:
                command satisfies never;
        }
    }

    async function moveShownTab(step: 1 | -1): Promise<void> {
        const focused = document.activeElement;
        tabs.reorderShown(step);
        await tick();
        if (focused instanceof HTMLElement && focused !== document.activeElement) {
            focused.focus({ preventScroll: true }); // a tab loses the focus when its place on the page changes
        }
        const tab = document.querySelector("[data-tab][data-shown=true]");
        tab?.scrollIntoView({ block: "nearest", inline: "nearest" }); // the bar may hold more tabs than fit
    }

    // Ctrl+Tab goes on to older tabs until Ctrl is released
    function endTabMoves(event: KeyboardEvent): void {
        if (event.key === "Control") {
            tabs.show(tabs.shownFile);
        }
    }

    // ============ preferences ============

    // the window has its theme already, the menu marks it
    async function loadPreferences(): Promise<void> {
        preferences = await readPreferences();
    }

    async function changeTheme(theme: ThemeChoice): Promise<void> {
        preferences = { ...preferences, theme };
        await setWindowTheme(theme);
        try {
            await writePreferences(preferences);
        } catch {
            toast("Could not save the theme for the next start.");
        }
    }

    // ============ side panel and navigation panel ============

    async function loadPanels(): Promise<void> {
        [sidePanel, navigationPanel] = await Promise.all([
            readPanelView("side-panel"),
            readPanelView("navigation-panel"),
        ]);
    }

    async function changeSidePanel(view: PanelView): Promise<void> {
        sidePanel = view;
        await storePanel("side-panel", view);
    }

    async function changeNavigationPanel(view: PanelView): Promise<void> {
        navigationPanel = view;
        await storePanel("navigation-panel", view);
    }

    async function storePanel(panel: PanelName, view: PanelView): Promise<void> {
        try {
            await writePanelView(panel, view);
        } catch {
            // the next start shows an older view, not worth a message
        }
    }

    async function toggleNavigationPanel(file: OpenFile): Promise<void> {
        const isFocused = document.activeElement?.closest("#navigation") != null;
        void changeNavigationPanel({ ...navigationPanel, isOpen: !navigationPanel.isOpen });
        if (isFocused) {
            await focusFirst(`row-${file.selectedId}`, `add-${file.pageRoot.id}`);
        }
    }

    // ============ problems panel ============

    // the first line takes the focus, as in VS Code
    async function toggleProblemsPanel({ selectedId }: OpenFile): Promise<void> {
        const isFocused = document.activeElement?.closest("#problems") != null;
        isProblemsPanelOpen = !isProblemsPanelOpen;
        if (isProblemsPanelOpen) {
            await focusFirst("problem-0", "problems");
            return;
        }
        if (isFocused) {
            await focusFirst(`row-${selectedId}`);
        }
    }

    // ============ search ============

    // a menu or the title bar is on neither side
    function noteSide({ target }: FocusEvent): void {
        if (!(target instanceof Element)) {
            return;
        }
        if (target.closest("[role=search]") !== null) {
            focusedSide = searchSide;
        } else if (target.closest("#json-view") !== null) {
            focusedSide = "json";
        } else if (target.closest("main") !== null) {
            focusedSide = "form";
        }
    }

    async function openSearch(): Promise<void> {
        if (tabs.shownFile === null) {
            return;
        }
        openedSide = focusedSide;
        const isInText = document.activeElement?.closest("#json-view") != null;
        const selectedText = isInText ? (editor?.getSelectedText() ?? "") : "";
        if (selectedText !== "") {
            searchQuery = { ...searchQuery, text: selectedText }; // as in VS Code
        }
        isSearchOpen = true;
        await focusFirst("search-text");
    }

    async function openReplace(): Promise<void> {
        isReplaceOpen = true;
        await openSearch();
        if (searchQuery.text !== "") {
            await focusFirst("replace-text");
        }
    }

    function closeSearch(): void {
        isSearchOpen = false;
        isReplaceOpen = false;
    }

    async function toggleReplace(): Promise<void> {
        if (isReplaceOpen) {
            isReplaceOpen = false;
            return;
        }
        await openReplace();
    }

    async function runSearchCommand(command: "find" | "replace" | "findNext" | "findPrevious"): Promise<void> {
        if (document.querySelector("[aria-modal=true]") !== null) {
            return; // a dialog keeps the focus
        }
        if (command === "replace") {
            await openReplace();
            return;
        }
        if (command === "find" || !isSearchOpen) {
            await openSearch();
            return;
        }
        await editor?.goToResult(command === "findNext" ? "next" : "previous");
    }

    // ============ recent files ============

    async function rememberPath(path: string): Promise<void> {
        const storedFiles = await readRecentFiles(); // the list on screen may still be loading
        await storeRecentFiles(addRecentFile(storedFiles, path, new Date()));
    }

    async function forgetPath(path: string): Promise<void> {
        const storedFiles = await readRecentFiles();
        await storeRecentFiles(storedFiles.filter((file) => file.path !== path));
    }

    async function storeRecentFiles(files: readonly RecentFile[]): Promise<void> {
        recentFiles = files;
        try {
            await writeRecentFiles(files);
        } catch {
            // an outdated list is not worth a message
        }
    }
</script>

<svelte:window
    onfocusin={noteSide}
    onkeydown={runShortcut}
    onkeyup={endTabMoves}
    onblur={() => tabs.show(tabs.shownFile)}
/>

<div class="bg-frame flex h-screen flex-col">
    <TitleBar
        shownFile={tabs.shownFile}
        {recentFiles}
        theme={preferences.theme}
        isSidePanelOpen={sidePanel.isOpen}
        isNavigationPanelOpen={navigationPanel.isOpen}
        {isProblemsPanelOpen}
        onShowStart={() => showTab(null)}
        onRun={runCommand}
        onOpen={(path) => openPaths([path])}
        onChangeTheme={(theme) => void changeTheme(theme)}
    />
    <div class="gap-frame px-frame pb-frame flex min-h-0 flex-1">
        {#if tabs.shownFile !== null && navigationPanel.isOpen}
            {#key tabs.shownFile}
                <NavigationPanel
                    file={tabs.shownFile}
                    width={navigationPanel.width}
                    closedParts={navigationPanel.closedParts}
                    templatesHeight={navigationPanel.templatesHeight}
                    onFindMatches={() => editor?.findMatches()}
                    onGoTo={(place) => void editor?.goToHeading(place)}
                    onResize={(width) => void changeNavigationPanel({ ...navigationPanel, width })}
                    onChangeParts={(closedParts) => void changeNavigationPanel({ ...navigationPanel, closedParts })}
                    onResizeTemplates={(templatesHeight) =>
                        void changeNavigationPanel({ ...navigationPanel, templatesHeight })}
                />
            {/key}
        {/if}
        <!-- the tabs over the file, and the side panel beside both. The panels give way in a narrow window -->
        <!-- the tabs stay while another file shows, as a dragged tab does -->
        <div
            class={[
                "gap-x-frame grid min-w-105 flex-1 grid-rows-[auto_minmax(0,1fr)] overflow-auto",
                tabs.shownFile !== null && sidePanel.isOpen
                    ? "grid-cols-[minmax(--spacing(105),1fr)_minmax(--spacing(55),auto)]"
                    : "grid-cols-[minmax(--spacing(105),1fr)]",
            ]}
        >
            {#if tabs.files.length > 0}
                <TabBar
                    files={tabs.files}
                    shownFile={tabs.shownFile}
                    onShow={showTab}
                    onClose={closeTab}
                    onReorder={(file, index) => tabs.reorder(file, index)}
                    onToggleLock={(file) => file.edit(toggleLock(file.document))}
                />
            {/if}
            {#if tabs.shownFile === null}
                <div
                    class={[
                        "bg-background rounded-b-panel row-start-2 overflow-auto border",
                        tabs.files.length > 0 ? "border-t-0" : "rounded-t-panel",
                    ]}
                >
                    <StartScreen
                        {recentFiles}
                        {isFileOver}
                        errorMessage={openErrorMessage}
                        onNew={openNewFile}
                        onChoose={chooseFiles}
                        onOpen={(path) => openPaths([path])}
                        onForget={forgetPath}
                    />
                </div>
            {:else}
                {#key tabs.shownFile}
                    <EditorScreen
                        bind:this={editor}
                        file={tabs.shownFile}
                        errorMessage={openErrorMessage}
                        onReload={reloadFile}
                        onReloadSidecar={(file) => file.reloadSidecar()}
                        onMinify={minifyFile}
                        problemsHeight={isProblemsPanelOpen ? problemsHeight : null}
                        onResizeProblems={(height) => (problemsHeight = height)}
                        searchQuery={isSearchOpen ? searchQuery : null}
                        {searchSide}
                        onSearch={(query) => (searchQuery = query)}
                        onCloseSearch={closeSearch}
                        replaceText={isReplaceOpen ? replaceText : null}
                        onToggleReplace={() => void toggleReplace()}
                        onReplaceTextChange={(text) => (replaceText = text)}
                        panelWidth={sidePanel.isOpen ? sidePanel.width : null}
                        onOpenPanel={() => void changeSidePanel({ ...sidePanel, isOpen: true })}
                        onResizePanel={(width) => void changeSidePanel({ ...sidePanel, width })}
                        {jsonWidthFraction}
                        onResizeJson={(widthFraction) => (jsonWidthFraction = widthFraction)}
                    />
                {/key}
            {/if}
        </div>
    </div>
</div>

<QuestionDialog {question} />
<Toaster />
<HoverTooltip />
<TextMenu onReadClipboard={readClipboard} />
