using System;
using System.Collections.Generic;
using Avalonia;
using Avalonia.Controls;
using Avalonia.Interactivity;
using Avalonia.VisualTree;
using Jastri.Core;
using Jastri.Desktop.ViewModels;
using Jastri.Desktop.ViewModels.Fields;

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

    // A flyout item sits in a popup, so it has no visual path back to the list. One view holds one list.
    private void OnAddKind(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || item.Tag is not FieldKind kind)
            return;
        if (DataContext is not ListFieldViewModel list)
            return;
        list.AddItem(kind);
    }

    private void OnRemoveTemplateKey(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel field)
            return;

        foreach (Visual ancestor in this.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is DocumentViewModel form)
            {
                form.RemoveFieldAt(field.Pointer);
                return;
            }
        }
    }

    // The key lands in the row template, which is one object every row is read from.
    // A flyout item sits in a popup, so the walk to the form starts from the view.
    private void OnAddTemplateKey(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || item.Tag is not string template)
            return;
        if (DataContext is not ListFieldViewModel list || list.TemplateRow is null)
            return;

        foreach (Visual ancestor in this.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is DocumentViewModel form)
            {
                form.AddKey(list.TemplateRow.Pointer, template);
                return;
            }
        }
    }

    // The candidates come from the rows, so the menu is filled when it opens rather than in XAML.
    private void OnTemplateMenuOpening(object? sender, EventArgs e)
    {
        if (sender is not MenuFlyout flyout || DataContext is not ListFieldViewModel list)
            return;

        List<MenuItem> items = [];
        MenuItem one = new() { Header = "One shape for every row" };
        one.Click += OnDeclareShape;
        items.Add(one);

        foreach (string key in list.TagCandidates)
        {
            MenuItem split = new() { Header = $"One shape per {key}", Tag = key };
            split.Click += OnDeclareShape;
            items.Add(split);
        }
        flyout.ItemsSource = items;
    }

    // The shape lands in the schema, so the document view model owns the write.
    // A flyout item sits in a popup, so the walk to the form starts from the view.
    private void OnDeclareShape(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || DataContext is not ListFieldViewModel list)
            return;

        foreach (Visual ancestor in this.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is DocumentViewModel form)
            {
                form.DeclareListShape(list.Pointer, item.Tag as string);
                return;
            }
        }
    }

    // The branches come from the schema, so the menu is filled when it opens rather than in XAML.
    private void OnBranchMenuOpening(object? sender, EventArgs e)
    {
        if (sender is not MenuFlyout flyout || DataContext is not ListFieldViewModel list)
            return;

        List<MenuItem> items = new(list.Branches.Count);
        foreach (ListBranch branch in list.Branches)
        {
            MenuItem item = new() { Header = branch.Label, Tag = branch.Tag };
            item.Click += OnAddBranch;
            items.Add(item);
        }
        flyout.ItemsSource = items;
    }

    // A flyout item sits in a popup, so it has no visual path back to the list. One view holds one list.
    private void OnAddBranch(object? sender, RoutedEventArgs e)
    {
        if (sender is not MenuItem item || item.Tag is not string tag)
            return;
        if (DataContext is not ListFieldViewModel list)
            return;
        list.AddBranch(tag);
    }

    private void OnDeleteItem(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        Find<ListFieldViewModel>(button)?.RemoveItem(item);
    }

    // The card rows carry their own buttons, so the pressed one has to hand over to the row the value landed on.
    private void OnMoveRowUp(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        ListFieldViewModel? list = Find<ListFieldViewModel>(button);
        if (list is null)
            return;
        FocusSameButton(button, list.MoveItemUp(item));
    }

    private void OnMoveRowDown(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        ListFieldViewModel? list = Find<ListFieldViewModel>(button);
        if (list is null)
            return;
        FocusSameButton(button, list.MoveItemDown(item));
    }

    // A row keeps its slot while the value walks to another one, so focus follows the value. That puts the
    // buttons on the row the eye is on, and lets a repeated press carry one value along the list.
    private static void FocusSameButton(Button button, int slot)
    {
        if (slot < 0 || button.Parent is not Panel actions)
            return;
        if (button.FindAncestorOfType<ItemsControl>() is not { } rows)
            return;
        if (rows.ContainerFromIndex(slot) is not { } row)
            return;

        int place = actions.Children.IndexOf(button);
        foreach (Visual descendant in row.GetVisualDescendants())
        {
            if (descendant is not Panel panel || !panel.Classes.Contains("rowActions"))
                continue;
            if (place < panel.Children.Count && panel.Children[place] is Button same)
                same.Focus();
            return;   // a row holds one action group, so the search ends either way
        }
    }

    // The rule lands on the list, so the document view model owns the write.
    private void OnToggleRowName(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel field)
            return;
        Find<DocumentViewModel>(button)?.ToggleRowName(field.Pointer);
    }

    // A bar folds its fields open under it, and picking the open one closes it again.
    private void OnPickRow(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;
        ListFieldViewModel? list = Find<ListFieldViewModel>(button);
        if (list is null)
            return;

        // no fold fits this deep, so the bar does the only thing left that shows the row
        if (list.IsTooDeep)
        {
            Find<DocumentViewModel>(button)?.ZoomTo(item.Pointer);
            return;
        }

        if (ReferenceEquals(list.SelectedItem, item))
        {
            list.SelectedItem = null;
            return;
        }

        list.SelectedItem = item;
    }

    // Diving replaces the whole form, so the document view model owns the move.
    private void OnDiveItem(object? sender, RoutedEventArgs e)
    {
        if (sender is not Button button || button.DataContext is not FieldViewModel item)
            return;

        // the button sits inside the bar, and Click bubbles, so the bar must not also pick the row
        e.Handled = true;
        Find<DocumentViewModel>(button)?.ZoomTo(item.Pointer);
    }

    // A row button holds its own field, so the owner is the nearest ancestor that has one.
    private static T? Find<T>(Control control) where T : class
    {
        foreach (Visual ancestor in control.GetVisualAncestors())
        {
            if (ancestor is StyledElement styled && styled.DataContext is T match)
                return match;
        }
        return null;
    }
}
