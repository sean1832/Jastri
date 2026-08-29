using System.Collections.Generic;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Platform.Storage;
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

    private async void OnBrowseFile(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not PathFieldViewModel field)
            return;

        var options = new FilePickerOpenOptions
        {
            Title = "Choose a file",
            AllowMultiple = false,
        };
        if (field.ShowThumbnail)
            options.FileTypeFilter = [FilePickerFileTypes.ImageAll];
        if (field.StartFolder is { } folder)
            options.SuggestedStartLocation = await StorageProvider.TryGetFolderFromPathAsync(folder).ConfigureAwait(false);

        IReadOnlyList<IStorageFile> picked = await StorageProvider.OpenFilePickerAsync(options).ConfigureAwait(false);
        if (picked.Count == 0)
            return;
        string? path = picked[0].TryGetLocalPath();
        if (path is null)
            return; // a file from a cloud provider has no path on this machine
        field.SetPickedFile(path);
    }
    
    // The thumbnail sits in a data template, so its click lands here on the window.
    private void OnShowPreview(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not PathFieldViewModel field)
            return;
        if (field.Image is null)
            return;

        PreviewImage.Source = field.Image;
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
    
    private void OnAddItem(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not ListFieldViewModel list)
            return;
        list.AddItem();
    }

    private void OnDeleteItem(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        FindList(button)?.RemoveItem(item);
    }

    private void OnMoveItemUp(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        FindList(button)?.MoveItemUp(item);
    }

    private void OnMoveItemDown(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        FindList(button)?.MoveItemDown(item);
    }

    // A row button holds its own field, so the list it belongs to is the nearest ancestor that has one.
    private static ListFieldViewModel? FindList(Control control)
    {
        foreach (Visual ancestor in control.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is ListFieldViewModel list)
                return list;
        }
        return null;
    }
    

    private void ClosePreview()
    {
        PreviewOverlay.IsVisible = false;
        PreviewImage.Source = null;   // the picture belongs to the field, so it is only unhooked here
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