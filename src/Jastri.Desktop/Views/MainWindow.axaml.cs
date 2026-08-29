using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.Media;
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
    
    // A crumb jumps the form back up the path.
    private void OnCrumbClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not CrumbViewModel crumb)
            return;
        if (DataContext is DocumentViewModel form)
            form.ZoomTo(crumb.Pointer);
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
