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

namespace Jastri.Desktop.Views;

public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        AddHandler(PointerWheelChangedEvent, OnPointerWheelChanged, RoutingStrategies.Tunnel);
        AddHandler(KeyDownEvent, OnPreviewKeyDown, RoutingStrategies.Tunnel);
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
