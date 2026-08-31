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

    private void OnRemoveKey(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel field)
            return;
        Find(button)?.RemoveFieldAt(field.Pointer);
    }

    private void OnToggleRowName(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel field)
            return;
        Find(button)?.ToggleRowName(field.Pointer);
    }

    // A key edit lands on the document, so the owner is the nearest ancestor that holds the form.
    private static DocumentViewModel? Find(Control control)
    {
        foreach (Visual ancestor in control.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is DocumentViewModel form)
                return form;
        }
        return null;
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
