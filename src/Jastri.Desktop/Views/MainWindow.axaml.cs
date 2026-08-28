using Avalonia;
using Avalonia.Controls;
using Avalonia.Controls.Presenters;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.VisualTree;

namespace Jastri.Desktop.Views;

public partial class MainWindow : Window
{
    public MainWindow()
    {
        InitializeComponent();
        AddHandler(PointerWheelChangedEvent, OnPointerWheelChanged, RoutingStrategies.Tunnel);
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