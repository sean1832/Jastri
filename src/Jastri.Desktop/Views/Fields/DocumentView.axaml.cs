using Avalonia.Controls;
using Avalonia.Interactivity;
using Jastri.Desktop.ViewModels;


namespace Jastri.Desktop.Views.Fields;

public partial class DocumentView : UserControl
{
    public DocumentView()
    {
        InitializeComponent();
    }
    
    // A crumb jumps the form back up the path.
    private void OnCrumbClick(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not CrumbViewModel crumb)
            return;
        if (DataContext is DocumentViewModel form)
            form.ZoomTo(crumb.Pointer);
    }
}