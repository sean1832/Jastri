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
using Jastri.Desktop.Views.Fields;

namespace Jastri.Desktop.Views;

public partial class MainWindow : Window
{
    // How far the pointer travels before a press on a palette button becomes a drag.
    private const double PaletteDragThreshold = 4;

    // What an open panel keeps, so the splitter can never crush one out of reach.
    private const double MinPanelHeight = 90;

    private static readonly GridLength Fill = new(1, GridUnitType.Star);

    private GridLength _settingsHeight = new(300);

    private string? _paletteTemplate;
    private Point _palettePressPoint;

    // The press that starts a drag. Avalonia takes the pressed args, not the move that follows.
    private PointerPressedEventArgs? _palettePressArgs;

    public MainWindow()
    {
        InitializeComponent();
        AddHandler(PointerWheelChangedEvent, OnPointerWheelChanged, RoutingStrategies.Tunnel);
        AddHandler(KeyDownEvent, OnPreviewKeyDown, RoutingStrategies.Tunnel);

        // Tunnel, or the button would take the press and no drag could ever start.
        Palette.AddHandler(PointerPressedEvent, OnPalettePressed, RoutingStrategies.Tunnel);
        Palette.AddHandler(PointerMovedEvent, OnPaletteMoved, RoutingStrategies.Tunnel);
        Palette.AddHandler(PointerReleasedEvent, OnPaletteReleased, RoutingStrategies.Tunnel);

        LayoutRightDock();
    }

    private void OnDockHeadClick(object? sender, RoutedEventArgs e)
    {
        LayoutRightDock();
    }

    // The two panels of the right dock. A shut one folds to its header and gives the rest of the
    // room to the other. The heights are written here rather than bound, because the splitter
    // writes the same property and a binding would be lost the first time it dragged.
    private void LayoutRightDock()
    {
        RowDefinitions rows = RightDock.RowDefinitions;
        if (rows[0].Height.IsAbsolute)
            _settingsHeight = rows[0].Height;

        bool settings = SettingsHead.IsChecked == true;
        bool problems = ProblemsHead.IsChecked == true;

        SettingsBody.IsVisible = settings;
        ProblemsBody.IsVisible = problems;
        DockSplit.IsVisible = settings && problems;

        if (!settings)
        {
            rows[0].MinHeight = 0;
            rows[0].Height = GridLength.Auto;
        }
        else if (problems)
        {
            rows[0].MinHeight = MinPanelHeight;
            rows[0].Height = _settingsHeight;
        }
        else
        {
            rows[0].MinHeight = MinPanelHeight;
            rows[0].Height = Fill;
        }

        if (!problems)
        {
            rows[2].MinHeight = 0;
            rows[2].Height = GridLength.Auto;
            return;
        }
        rows[2].MinHeight = MinPanelHeight;
        rows[2].Height = Fill;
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
        if (e.Key != Key.Escape || !PreviewOverlay.IsVisible)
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

    private async void OnSave(object? sender, RoutedEventArgs e)
    {
        DocumentViewModel? form = Shell?.ActiveDocument;
        if (form is null)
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

        await PickAndSave(form);
    }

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
    
    // The Tag names the palette entry, so the shape table stays in the view model.
    private void OnAddField(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.Tag is not string templateName)
            return;

        Shell?.ActiveDocument?.AddField(templateName);
    }

    // Held, not dragged. A drag started on the press would eat the click, and the button would
    // stop adding beside the picked field.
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
