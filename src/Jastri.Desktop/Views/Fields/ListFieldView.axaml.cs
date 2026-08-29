using Avalonia;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.VisualTree;
using Jastri.Desktop.ViewModels;

namespace Jastri.Desktop.Views.Fields;

/// <summary>The form row for one array field, shown as a folding group of rows.</summary>
public partial class ListFieldView : UserControl
{
    public ListFieldView()
    {
        InitializeComponent();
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

    // An overview bar opens its row in the detail pane.
    private void OnSelectItem(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        ListFieldViewModel? list = FindList(button);
        if (list is not null)
            list.SelectedItem = item;
    }

    // The X in the detail bar returns to the overview.
    private void OnCloseDetail(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not ListFieldViewModel list)
            return;
        list.SelectedItem = null;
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
}
