using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Media;
using Avalonia.Platform.Storage;
using Avalonia.Threading;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;
using Jastri.Desktop.Views.Fields;

namespace Jastri.Desktop.Views;

public partial class MainWindow : Window
{
    // How far the pointer travels before a press on a palette button becomes a drag.
    private const double PaletteDragThreshold = 4;

    // How far the pointer travels before a press on a tab becomes a drag.
    private const double TabDragThreshold = 4;

    // How far one press of a step button moves the tab strip.
    private const double TabStep = 120;

    // What an open panel keeps, so the splitter can never crush one out of reach.
    private const double MinPanelHeight = 90;
    private const string RepositoryUrl = "https://github.com/sean1832/Jastri";

    private static readonly GridLength Fill = new(1, GridUnitType.Star);

    private string? _paletteTemplate;
    private Point _palettePressPoint;
    private GridLength _problemsHeight = new(300);

    // The tab under a held press, and whether that press has become a drag.
    private DocumentViewModel? _pressedTab;
    private Point _tabPressPoint;
    private bool _draggingTab;

    // Where inside the tab the press landed, so the lifted tab keeps its grip on the pointer.
    private double _tabGrab;

    // The press that starts a drag. Avalonia takes the pressed args, not the move that follows.
    private PointerPressedEventArgs? _palettePressArgs;

    public MainWindow()
    {
        InitializeComponent();
        AddHandler(PointerWheelChangedEvent, OnPointerWheelChanged, RoutingStrategies.Tunnel);
        AddHandler(KeyDownEvent, OnPreviewKeyDown, RoutingStrategies.Tunnel);

        // The whole window takes a dropped file, so the drop has no small target to hit.
        DragDrop.SetAllowDrop(this, true);
        AddHandler(DragDrop.DragOverEvent, OnFileDragOver);
        AddHandler(DragDrop.DropEvent, OnFileDrop);

        // Bubble, so a focused text box keeps its own undo and caret keys.
        KeyDown += OnShortcutKeyDown;

        // Tunnel, or the button would take the press and no drag could ever start.
        Palette.AddHandler(PointerPressedEvent, OnPalettePressed, RoutingStrategies.Tunnel);
        Palette.AddHandler(PointerMovedEvent, OnPaletteMoved, RoutingStrategies.Tunnel);
        Palette.AddHandler(PointerReleasedEvent, OnPaletteReleased, RoutingStrategies.Tunnel);

        // Tunnel, or the item would take the press and no drag could ever start.
        Tabs.AddHandler(PointerPressedEvent, OnTabPressed, RoutingStrategies.Tunnel);
        Tabs.AddHandler(PointerMovedEvent, OnTabMoved, RoutingStrategies.Tunnel);
        Tabs.AddHandler(PointerReleasedEvent, OnTabReleased, RoutingStrategies.Tunnel);
        Tabs.PointerCaptureLost += OnTabCaptureLost;
        TabScroll.ScrollChanged += OnTabStripSized;
        TabScroll.SizeChanged += OnTabStripSized;

        LayoutRightDock();
    }

    private void OnDockHeadClick(object? sender, RoutedEventArgs e)
    {
        LayoutRightDock();
    }

    // The View menu drives the same headers the user can click, so the dock has one source of truth.
    private void OnToggleSettingsPanel(object? sender, RoutedEventArgs e)
    {
        SettingsHead.IsChecked = SettingsHead.IsChecked != true;
        LayoutRightDock();
    }

    private void OnToggleProblemsPanel(object? sender, RoutedEventArgs e)
    {
        ProblemsHead.IsChecked = ProblemsHead.IsChecked != true;
        LayoutRightDock();
    }

    // The two panels of the right dock. A shut one folds to its header and gives the rest of the
    // room to the other. The heights are written here rather than bound, because the splitter
    // writes the same property and a binding would be lost the first time it dragged.
    private void LayoutRightDock()
    {
        RowDefinitions rows = RightDock.RowDefinitions;
        if (rows[2].Height.IsAbsolute)
            _problemsHeight = rows[2].Height;

        bool settings = SettingsHead.IsChecked == true;
        bool problems = ProblemsHead.IsChecked == true;

        SettingsBody.IsVisible = settings;
        ProblemsBody.IsVisible = problems;
        DockSplit.IsVisible = settings && problems;

        if (settings)
        {
            rows[0].MinHeight = MinPanelHeight;
            rows[0].Height = Fill;
        }
        else
        {
            rows[0].MinHeight = 0;
            rows[0].Height = GridLength.Auto;
        }

        if (!problems)
        {
            rows[2].MinHeight = 0;
            rows[2].Height = GridLength.Auto;
            return;
        }

        rows[2].MinHeight = MinPanelHeight;
        rows[2].Height = settings ? _problemsHeight : Fill;
    }

    /// <summary>Opens the full-window picture overlay.</summary>
    /// <param name="image">The picture to show.</param>
    public void ShowPreview(IImage image)
    {
        PreviewImage.Source = image;
        PreviewOverlay.IsVisible = true;
    }

    private void OnClosePreview(object? sender, PointerPressedEventArgs e)
    {
        ClosePreview();
    }

    // Tunnel, so Escape closes the picture even while a text box has the focus.
    private void OnPreviewKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key != Key.Escape)
            return;
        if (ConfirmOverlay.IsVisible)
        {
            CloseConfirm(false);
            e.Handled = true;
            return;
        }
        if (!PreviewOverlay.IsVisible)
            return;
        ClosePreview();
        e.Handled = true;
    }
    
    private static readonly FilePickerFileType JsonFiles = new("JSON files")
    {
        Patterns = ["*.json"],
    };

    private ShellViewModel? Shell => DataContext as ShellViewModel;

    private void OnNew(object? sender, RoutedEventArgs e)
    {
        Shell?.NewDocument();
    }

    private async void OnOpen(object? sender, RoutedEventArgs e)
    {
        ShellViewModel? shell = Shell;
        if (shell is null)
            return;

        IReadOnlyList<IStorageFile> files = await StorageProvider.OpenFilePickerAsync(new FilePickerOpenOptions
        {
            Title = "Open",
            AllowMultiple = false,
            FileTypeFilter = [JsonFiles],
        });

        if (files.Count == 0)
            return;

        string? path = files[0].TryGetLocalPath();
        if (path is null)
            return;

        shell.OpenFile(path);
    }

    // ----------------FILE DROP----------------

    // What a dropped file must be called to hold a document.
    private const string DocumentExtension = ".json";

    // The cursor answers before the drop, so a file the window cannot open never lands.
    // A field or palette drag carries no file and is left to the form.
    private void OnFileDragOver(object? sender, DragEventArgs e)
    {
        if (!e.DataTransfer.Contains(DataFormat.File))
            return;

        e.DragEffects = DroppedDocuments(e.DataTransfer).Count > 0
            ? DragDropEffects.Copy
            : DragDropEffects.None;
    }

    private async void OnFileDrop(object? sender, DragEventArgs e)
    {
        if (Shell is not ShellViewModel shell || !e.DataTransfer.Contains(DataFormat.File))
            return;

        e.Handled = true;
        List<string> paths = DroppedDocuments(e.DataTransfer);
        if (paths.Count == 0)
        {
            await Alert("Cannot open", "Only .json files can be opened.");
            return;
        }

        var refusals = new List<string>();
        foreach (string path in paths)
        {
            if (!shell.TryOpenFile(path, out string? refusal))
                refusals.Add(refusal!);
        }

        if (refusals.Count > 0)
            await Alert("Cannot open", string.Join(" ", refusals));
    }

    // The files a drag carries that this window can open. A folder, an item with no path on this
    // machine, and every other extension all leave the list.
    private static List<string> DroppedDocuments(IDataTransfer transfer)
    {
        var paths = new List<string>();
        IStorageItem[]? items = transfer.TryGetFiles();
        if (items is null)
            return paths;

        foreach (IStorageItem item in items)
        {
            if (item is not IStorageFile file)
                continue;

            string? path = file.TryGetLocalPath();
            if (path is null)
                continue;
            if (!path.EndsWith(DocumentExtension, StringComparison.OrdinalIgnoreCase))
                continue;

            paths.Add(path);
        }

        return paths;
    }

    // ----------------SAVE----------------
    
    private async void OnSave(object? sender, RoutedEventArgs e)
    {
        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null)
            return;
        if (!await AgreeToSave(form))
            return;
        if (form.FilePath is null)
        {
            await PickAndSave(form);
            return;
        }

        form.Save();
    }

    private async void OnSaveAs(object? sender, RoutedEventArgs e)
    {
        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null)
            return;
        if (!await AgreeToSave(form))
            return;

        await PickAndSave(form);
    }
    
    // The key gesture skips the greyed-out menu, so the refusal is named here as well as shown there.
    private async Task<bool> AgreeToSave(DocumentViewModel form)
    {
        if (!form.CanSave)
        {
            form.ShowNotice(DocumentViewModel.SaveRefusal);
            return false;
        }
        if (!form.NeedsSaveConfirm)
            return true;

        return await Confirm(
            "Save with problems?",
            "Some rules are still broken. The file is written as it stands.",
            "Save anyway");
    }

    // ----------------CONFIRM----------------
    
    private TaskCompletionSource<bool>? _confirm;

    // Avalonia has no in-window modal, so the overlay hands its answer back through a task.
    private Task<bool> Confirm(string title, string body, string acceptText, bool canCancel = true)
    {
        if (_confirm is not null)
            return Task.FromResult(false);   // the key gesture reaches past the overlay, so one question at a time

        ConfirmTitle.Text = title;
        ConfirmBody.Text = body;
        ConfirmAccept.Content = acceptText;
        ConfirmCancel.IsVisible = canCancel;
        ConfirmOverlay.IsVisible = true;
        ConfirmAccept.Focus();

        _confirm = new TaskCompletionSource<bool>();
        return _confirm.Task;
    }

    // The same overlay carries a message. Nothing is asked, so the second button leaves.
    private Task Alert(string title, string body)
    {
        return Confirm(title, body, "OK", canCancel: false);
    }

    private void OnConfirmAccept(object? sender, RoutedEventArgs e)
    {
        CloseConfirm(true);
    }

    private void OnConfirmCancel(object? sender, RoutedEventArgs e)
    {
        CloseConfirm(false);
    }

    private void CloseConfirm(bool answer)
    {
        ConfirmOverlay.IsVisible = false;
        TaskCompletionSource<bool>? pending = _confirm;
        _confirm = null;
        pending?.SetResult(answer);   // cleared first, so a second click cannot answer twice
    }
    
    // ----------------UNDO/REDO----------------
    
    private void OnUndo(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.Undo();
    }

    private void OnRedo(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.Redo();
    }

    // The close button sits inside the tab, so a click must not also select the tab.
    private void OnCloseTab(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not DocumentViewModel form)
            return;

        e.Handled = true;
        Shell?.CloseDocument(form);
    }

    private void OnCloseActiveTab(object? sender, RoutedEventArgs e)
    {
        ShellViewModel? shell = Shell;
        if (shell?.ActiveDocument is not DocumentViewModel form)
            return;

        shell.CloseDocument(form);
    }

    // ===== Tab strip =====

    // Held, not dragged. A press that never travels is a click, and a click picks the tab.
    private void OnTabPressed(object? sender, PointerPressedEventArgs e)
    {
        if (InsideButton(e.Source) || TabDocument(e.Source) is not DocumentViewModel form)
            return;
        if (Shell is not ShellViewModel shell)
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
            return;

        _pressedTab = form;
        _tabPressPoint = e.GetPosition(Tabs);
        _tabGrab = TabBounds(shell.Documents.IndexOf(form)) is Rect bounds
            ? _tabPressPoint.X - bounds.X
            : 0;
        _draggingTab = false;
    }

    // The strip is one row, so only travel across it counts.
    private void OnTabMoved(object? sender, PointerEventArgs e)
    {
        if (_pressedTab is null)
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            EndTabDrag(e.Pointer);
            return;
        }

        Point point = e.GetPosition(Tabs);
        if (!_draggingTab)
        {
            if (Math.Abs(point.X - _tabPressPoint.X) < TabDragThreshold)
                return;

            _draggingTab = true;
            // Taken from the item, so a pointer that leaves the strip still moves the tab.
            e.Pointer.Capture(Tabs);
        }

        DragTabTo(point);
        LiftTab(point);
    }

    private void OnTabReleased(object? sender, PointerReleasedEventArgs e)
    {
        EndTabDrag(e.Pointer);
    }

    private void OnTabCaptureLost(object? sender, PointerCaptureLostEventArgs e)
    {
        _pressedTab = null;
        _draggingTab = false;
    }

    private void EndTabDrag(IPointer pointer)
    {
        if (_draggingTab)
            pointer.Capture(null);

        DropTabs();
        _pressedTab = null;
        _draggingTab = false;
    }

    // The held tab rides the pointer. Without it the tab jumps between slots and the user
    // cannot tell which one they are carrying.
    private void LiftTab(Point point)
    {
        if (Shell is not ShellViewModel shell || _pressedTab is null)
            return;

        int index = shell.Documents.IndexOf(_pressedTab);
        if (index < 0 || TabBounds(index) is not Rect bounds)
            return;
        if (Tabs.ContainerFromIndex(index) is not Control container)
            return;

        // The slot the tab belongs to, against where the pointer wants it.
        container.RenderTransform = new TranslateTransform(point.X - _tabGrab - bounds.X, 0);
        container.ZIndex = 1;
        container.Classes.Set("dragging", true);
    }

    // Every tab is put back down, because a released tab is not always the one that was lifted.
    private void DropTabs()
    {
        for (int index = 0; index < Tabs.ItemCount; index++)
        {
            if (Tabs.ContainerFromIndex(index) is not Control container)
                continue;

            container.RenderTransform = null;
            container.ZIndex = 0;
            container.Classes.Set("dragging", false);
        }
    }

    // The tab lands where the pointer is, once the pointer passes the middle of the tab it is
    // over. A tab that swapped on the near edge would swap straight back and flicker.
    private void DragTabTo(Point point)
    {
        if (Shell is not ShellViewModel shell || _pressedTab is null)
            return;

        int from = shell.Documents.IndexOf(_pressedTab);
        if (from < 0)
            return;

        for (int index = 0; index < shell.Documents.Count; index++)
        {
            if (index == from || TabBounds(index) is not Rect bounds)
                continue;
            if (point.X < bounds.X || point.X > bounds.Right)
                continue;

            double middle = bounds.X + bounds.Width / 2;
            bool passed = index > from ? point.X > middle : point.X < middle;
            if (!passed)
                return;

            shell.MoveDocument(_pressedTab, index);
            // The strip drops its pick when a row moves under it, so the pick is written back.
            Tabs.SelectedItem = shell.ActiveDocument;
            return;
        }
    }

    private void OnTabStepLeft(object? sender, RoutedEventArgs e)
    {
        StepTabs(-TabStep);
    }

    private void OnTabStepRight(object? sender, RoutedEventArgs e)
    {
        StepTabs(TabStep);
    }

    private void StepTabs(double delta)
    {
        ScrollTabsTo(TabScroll.Offset.X + delta);
    }

    // Both steps leave when every tab fits.
    private void OnTabStripSized(object? sender, EventArgs e)
    {
        // Rounding, or the steps flicker at the exact fit.
        bool overflows = TabScroll.Extent.Width > TabScroll.Viewport.Width + 0.5;
        TabStepLeft.IsVisible = overflows;
        TabStepRight.IsVisible = overflows;
    }

    // The strip carries the pick to the shell rather than binding it back. A move empties the
    // pick for an instant, and an empty ActiveDocument would clear the workspace mid drag.
    private void OnTabSelectionChanged(object? sender, SelectionChangedEventArgs e)
    {
        if (Tabs.SelectedItem is not DocumentViewModel form || Shell is not ShellViewModel shell)
            return;

        shell.ActiveDocument = form;
        // Posted, because a tab added this frame has no row to scroll to yet.
        Dispatcher.UIThread.Post(ShowActiveTab);
    }

    private void ShowActiveTab()
    {
        if (TabBounds(Tabs.SelectedIndex) is not Rect bounds)
            return;

        double offset = TabScroll.Offset.X;
        if (bounds.X < offset)
            ScrollTabsTo(bounds.X);
        else if (bounds.Right > offset + TabScroll.Viewport.Width)
            ScrollTabsTo(bounds.Right - TabScroll.Viewport.Width);
    }

    private void ScrollTabsTo(double offset)
    {
        double limit = Math.Max(0, TabScroll.Extent.Width - TabScroll.Viewport.Width);
        TabScroll.Offset = new Vector(Math.Clamp(offset, 0, limit), TabScroll.Offset.Y);
    }

    // The slot a tab sits in. Read off the panel, so a lifted tab still reports the slot it
    // belongs to rather than where the pointer has carried it.
    private Rect? TabBounds(int index)
    {
        if (index < 0 || Tabs.ContainerFromIndex(index) is not Control container)
            return null;
        if (Tabs.ItemsPanelRoot is not Panel panel || panel.TranslatePoint(default, Tabs) is not Point origin)
            return null;

        return container.Bounds.Translate(origin - default(Point));
    }

    // The close X is not a drag handle.
    private static bool InsideButton(object? source)
    {
        for (Visual? node = source as Visual; node is not null and not ListBoxItem; node = node.GetVisualParent())
        {
            if (node is Button)
                return true;
        }
        return false;
    }

    private static DocumentViewModel? TabDocument(object? source)
    {
        for (Visual? node = source as Visual; node is not null; node = node.GetVisualParent())
        {
            if (node is ListBoxItem { DataContext: DocumentViewModel form })
                return form;
        }
        return null;
    }

    private void OnExit(object? sender, RoutedEventArgs e)
    {
        Close();
    }
    
    // ===== Caption buttons =====

    // A square when the window can grow, two offset squares when it can only shrink back.
    private static readonly Geometry MaximizeGlyph = Geometry.Parse("M 0.5,0.5 H 9.5 V 9.5 H 0.5 Z");
    private static readonly Geometry RestoreGlyph = Geometry.Parse("M 2.5,0.5 H 9.5 V 7.5 M 0.5,2.5 H 7.5 V 9.5 H 0.5 Z");

    private void OnMinimizeWindow(object? sender, RoutedEventArgs e)
    {
        WindowState = WindowState.Minimized;
    }

    private void OnMaximizeWindow(object? sender, RoutedEventArgs e)
    {
        WindowState = WindowState == WindowState.Maximized ? WindowState.Normal : WindowState.Maximized;
    }

    private void OnCloseWindow(object? sender, RoutedEventArgs e)
    {
        Close();
    }
    
    // The menu bar doubles as the title bar. A press on empty bar space hands the window to the
    // OS mover. A press that lands on the menu or on any button is left for that control.
    // The state also changes from a drag to the screen top or a snap, so the glyph is driven
    // by the property rather than by the click.
    protected override void OnPropertyChanged(AvaloniaPropertyChangedEventArgs change)
    {
        base.OnPropertyChanged(change);
        if (change.Property != WindowStateProperty || MaxGlyph is null)
            return;

        MaxGlyph.Data = WindowState == WindowState.Maximized ? RestoreGlyph : MaximizeGlyph;
    }


    private async Task PickAndSave(DocumentViewModel form)
    {
        string suggested = "content.json";
        if (form.FilePath is not null)
            suggested = form.FileName;

        IStorageFile? file = await StorageProvider.SaveFilePickerAsync(new FilePickerSaveOptions
        {
            Title = "Save as",
            SuggestedFileName = suggested,
            DefaultExtension = "json",
            FileTypeChoices = [JsonFiles],
        });

        string? path = file?.TryGetLocalPath();
        if (path is null)
            return;

        form.SaveAs(path);
    }

    private void ClosePreview()
    {
        PreviewOverlay.IsVisible = false;
        PreviewImage.Source = null;   // the picture belongs to the field, so it is only unhooked here
    }
    
    // A problem row opens the field that broke the rule.
    private void OnProblemClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not ProblemViewModel problem)
            return;

        Shell?.ActiveDocument?.Reveal(problem.Pointer);
        ScrollToField(problem.Pointer);
    }

    // The status bar count opens the first problem.
    private void OnFirstProblem(object? sender, RoutedEventArgs e)
    {
        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null || form.Problems.Count == 0)
            return;

        string pointer = form.Problems[0].Pointer;
        form.Reveal(pointer);
        ScrollToField(pointer);
    }

    // A tree row opens its field in the form.
    private void OnNodeClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not TreeNodeViewModel node)
            return;

        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null)
            return;

        form.SelectNode(node);
        ScrollToField(node.Pointer);
    }

    // Breathing room above a field parked at the top of the workspace.
    private const double FieldTopGap = 12;

    // Reveal rebuilds the form, so the visual for the field only exists after the next layout pass.
    private void ScrollToField(string pointer)
    {
        Dispatcher.UIThread.Post(() =>
        {
            Control? target = FindField(pointer);
            if (target is null)
            {
                Workspace.ScrollToHome();   // the form zoomed, so the field is the page itself
                return;
            }

            Point? position = target.TranslatePoint(default, Workspace);
            if (position is null)
                return;

            // the scroller clamps the value, so a field near the end stops short of the top
            double top = Workspace.Offset.Y + position.Value.Y - FieldTopGap;
            Workspace.Offset = new Vector(Workspace.Offset.X, top);
        }, DispatcherPriority.Loaded);
    }

    // Data context flows down, so the first match is the outermost visual of the field.
    private Control? FindField(string pointer)
    {
        foreach (Visual visual in Workspace.GetVisualDescendants())
        {
            if (visual is not Control control || control.DataContext is not FieldViewModel field)
                continue;
            if (field.Pointer == pointer)
                return control;
        }

        return null;
    }

    // A pick stays on the page, so this is the only tree control that opens a row on its own page.
    private void OnNodeDive(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not TreeNodeViewModel node)
            return;

        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null)
            return;

        e.Handled = true;
        form.DiveNode(node);
        ScrollToField(node.Pointer);
    }

    // The caret sits inside the row, so a click on it must not also pick the row.
    private void OnNodeToggle(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not TreeNodeViewModel node)
            return;

        e.Handled = true;
        Shell?.ActiveDocument?.ToggleNode(node);
    }
    
    private void OnNodeHide(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not TreeNodeViewModel node)
            return;

        e.Handled = true;
        Shell?.ActiveDocument?.ToggleHidden(node);
    }
    
    // Held, not dragged. A drag is the only way to add a field, so a press that never travels
    // is a stray click and must write nothing.
    private void OnPalettePressed(object? sender, PointerPressedEventArgs e)
    {
        if (PaletteTemplate(e.Source) is not string templateName)
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
            return;

        _paletteTemplate = templateName;
        _palettePressArgs = e;
        _palettePressPoint = e.GetPosition(this);
    }

    private void OnPaletteReleased(object? sender, PointerReleasedEventArgs e)
    {
        _paletteTemplate = null;
        _palettePressArgs = null;
    }

    // The form is the drop target and reads the shape name off the transfer.
    private async void OnPaletteMoved(object? sender, PointerEventArgs e)
    {
        if (_paletteTemplate is null || _palettePressArgs is null)
            return;
        if (!e.GetCurrentPoint(this).Properties.IsLeftButtonPressed)
        {
            _paletteTemplate = null;
            _palettePressArgs = null;
            return;
        }

        Point point = e.GetPosition(this);
        if (Math.Abs(point.X - _palettePressPoint.X) < PaletteDragThreshold
            && Math.Abs(point.Y - _palettePressPoint.Y) < PaletteDragThreshold)
        {
            return;
        }

        string templateName = _paletteTemplate;
        PointerPressedEventArgs press = _palettePressArgs;
        _paletteTemplate = null;
        _palettePressArgs = null;

        var transfer = new DataTransfer();
        transfer.Add(DataTransferItem.Create(DocumentView.TemplateFormat, templateName));
        await DragDrop.DoDragDropAsync(press, transfer, DragDropEffects.Copy);
    }

    private static string? PaletteTemplate(object? source)
    {
        for (Visual? node = source as Visual; node is not null; node = node.GetVisualParent())
        {
            if (node is Button { Tag: string templateName })
                return templateName;
        }
        return null;
    }

    private void OnRemoveField(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.RemoveField();
    }

    private void OnAddChoice(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.Settings?.AddChoice();
    }

    private void OnRemoveChoice(object? sender, RoutedEventArgs e)
    {
        if (Choice(sender) is not { } choice)
            return;
        Shell?.ActiveDocument?.Settings?.RemoveChoice(choice);
    }

    private void OnMoveChoiceUp(object? sender, RoutedEventArgs e)
    {
        if (Choice(sender) is not { } choice)
            return;
        Shell?.ActiveDocument?.Settings?.MoveChoiceUp(choice);
    }

    private void OnMoveChoiceDown(object? sender, RoutedEventArgs e)
    {
        if (Choice(sender) is not { } choice)
            return;
        Shell?.ActiveDocument?.Settings?.MoveChoiceDown(choice);
    }

    // A row button carries its own value, so the pressed one names which value the panel acts on.
    private static ChoiceValueViewModel? Choice(object? sender)
    {
        if (sender is not Button button)
            return null;
        return button.DataContext as ChoiceValueViewModel;
    }

    private void OnMoveFieldUp(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.MoveFieldUp();
    }

    private void OnMoveFieldDown(object? sender, RoutedEventArgs e)
    {
        Shell?.ActiveDocument?.MoveFieldDown();
    }

    private void OnEditMode(object? sender, RoutedEventArgs e)
    {
        if (Shell is not null)
            Shell.IsDesignMode = false;
    }

    private void OnDesignMode(object? sender, RoutedEventArgs e)
    {
        if (Shell is not null)
            Shell.IsDesignMode = true;
    }

    

    private void OnDocumentation(object? sender, RoutedEventArgs e)
    {
        _ = Launcher.LaunchUriAsync(new Uri(RepositoryUrl));
    }

    private void OnReportIssue(object? sender, RoutedEventArgs e)
    {
        _ = Launcher.LaunchUriAsync(new Uri(RepositoryUrl + "/issues"));
    }

    // Every gesture shown in the menu bar is handled here. A menu item only draws its gesture text.
    private void OnShortcutKeyDown(object? sender, KeyEventArgs e)
    {
        if (e.Key == Key.F1 && e.KeyModifiers == KeyModifiers.None)
        {
            OnDocumentation(sender, e);
            e.Handled = true;
            return;
        }

        // a text input owns the key while it holds focus, so a field is only removed from elsewhere
        if (e.Key == Key.Delete && e.KeyModifiers == KeyModifiers.None
            && FocusManager?.GetFocusedElement() is not TextBox)
        {
            OnRemoveField(sender, e);
            e.Handled = true;
            return;
        }

        bool shift = e.KeyModifiers.HasFlag(KeyModifiers.Shift);
        
        if (e.KeyModifiers.HasFlag(KeyModifiers.Control) && !e.KeyModifiers.HasFlag(KeyModifiers.Alt))
        {
            switch (e.Key)
            {
                case Key.N when !shift: OnNew(sender, e); break; // ctrl+N
                case Key.O when !shift: OnOpen(sender, e); break; // ctrl+O
                case Key.S when shift: OnSaveAs(sender, e); break; // ctrl+shift+S
                case Key.S: OnSave(sender, e); break; // ctrl+S
                case Key.W when !shift: OnCloseActiveTab(sender, e); break; // ctrl+W
                case Key.Z when !shift: OnUndo(sender, e); break; // ctrl+Z
                case Key.Y when !shift: OnRedo(sender, e); break; // ctrl+Y
                case Key.D1 when !shift: OnEditMode(sender, e); break; // ctrl+1
                case Key.D2 when !shift: OnDesignMode(sender, e); break; // ctrl+2
                default: return;
            }

            e.Handled = true;
            return;
        }

        if (e.KeyModifiers != KeyModifiers.Alt)
            return;

        switch (e.Key)
        {
            case Key.Up: OnMoveFieldUp(sender, e); break; // alt+up
            case Key.Down: OnMoveFieldDown(sender, e); break; // alt+down
            case Key.Left: Shell?.ActiveDocument?.GoUp(); break; // alt+left
            default: return;
        }

        e.Handled = true;
    }

    // A closed ComboBox moves its selection on the wheel. Tunnel runs before the control,
    // so hand the wheel to the page scroller and mark it handled.
    private static void OnPointerWheelChanged(object? sender, PointerWheelEventArgs e)
    {
        if (e.Source is not Visual source)
            return;

        var comboBox = source as ComboBox ?? source.FindAncestorOfType<ComboBox>();
        if (comboBox is null || comboBox.IsDropDownOpen)
            return;

        var scroller = comboBox.FindAncestorOfType<ScrollContentPresenter>();
        if (scroller is not null)
        {
            e.Source = scroller;
            scroller.RaiseEvent(e);
        }

        e.Handled = true;
    }
}
