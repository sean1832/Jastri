using System.Collections.Generic;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.Platform.Storage;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;
using Jastri.Desktop.Views;

namespace Jastri.Desktop.Views.Fields;

/// <summary>The form row for one file or image path field.</summary>
public partial class PathFieldView : UserControl
{
    public PathFieldView()
    {
        InitializeComponent();
    }

    private async void OnBrowseFile(object? sender, RoutedEventArgs e)
    {
        if (DataContext is not PathFieldViewModel field)
            return;
        if (TopLevel.GetTopLevel(this) is not { } topLevel)
            return;

        var options = new FilePickerOpenOptions
        {
            Title = "Choose a file",
            AllowMultiple = false,
        };
        if (field.ShowThumbnail)
            options.FileTypeFilter = [FilePickerFileTypes.ImageAll];
        if (field.StartFolder is { } folder)
            options.SuggestedStartLocation = await topLevel.StorageProvider.TryGetFolderFromPathAsync(folder).ConfigureAwait(false);

        IReadOnlyList<IStorageFile> picked = await topLevel.StorageProvider.OpenFilePickerAsync(options).ConfigureAwait(false);
        if (picked.Count == 0)
            return;
        string? path = picked[0].TryGetLocalPath();
        if (path is null)
            return; // a file from a cloud provider has no path on this machine
        field.SetPickedFile(path);
    }

    // The overlay covers the whole window, so the window owns showing it.
    private void OnShowPreview(object? sender, RoutedEventArgs e)
    {
        if (DataContext is not PathFieldViewModel field || field.Image is null)
            return;
        if (TopLevel.GetTopLevel(this) is MainWindow window)
            window.ShowPreview(field.Image);
    }
}
