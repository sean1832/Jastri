using Avalonia;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

namespace Jastri.Desktop.Views.Fields;

/// <summary>The form row for one nested object, shown as a folding group.</summary>
public partial class GroupFieldView : UserControl
{
    public GroupFieldView()
    {
        InitializeComponent();
    }

    // A flyout item sits in a popup, so the walk starts from the view rather than from the item.
    private void OnAddKey(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || item.Tag is not string template)
            return;
        if (DataContext is not GroupFieldViewModel group)
            return;

        foreach (Visual ancestor in this.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is DocumentViewModel form)
            {
                form.AddKey(group.Pointer, template);
                return;
            }
        }
    }
}
