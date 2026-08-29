using Avalonia;
using Avalonia.Controls;
using Avalonia.Input;
using Avalonia.Interactivity;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;


namespace Jastri.Desktop.Views.Fields;

public partial class DocumentView : UserControl
{
    public DocumentView()
    {
        InitializeComponent();
        AddHandler(PointerPressedEvent, OnFieldPressed, RoutingStrategies.Tunnel);
    }
    
    // A crumb jumps the form back up the path.
    private void OnCrumbClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not CrumbViewModel crumb)
            return;
        if (DataContext is DocumentViewModel form)
            form.ZoomTo(crumb.Pointer);
    }
    
    // Tunnel, so a click that lands on an input still names the field that input belongs to.
    private void OnFieldPressed(object? sender, PointerPressedEventArgs e)
    {
        if (DataContext is not DocumentViewModel form || !form.IsDesignMode)
            return;

        for (Visual? node = e.Source as Visual; node is not null; node = node.GetVisualParent())
        {
            if (node is StyledElement { DataContext: FieldViewModel field })
            {
                form.SelectField(field.Pointer);
                return;
            }
        }
    }
}